import { delay } from "@/lib/utils"
import { playSoundAndWait } from "@/services/audio/playSounds"
import { findPassingRule } from "@/services/checklists/checklistChecks"
import { getChecklistById } from "@/services/checklists/checklistLoader"
import { playReadback } from "@/services/checklists/checklistReadbacks"
import { waitForValidResponse } from "@/services/checklists/checklistSpeech"
import { clearEcamChecklist, EcamRun } from "@/services/ecamSync"
import { executeFlow } from "@/services/flows/flowRunner"
import { useChecklistStore } from "@/store/checklistStore"
import { usePerformanceStore } from "@/store/performanceStore"
import { useSettingsStore } from "@/store/settingsStore"
import { useVoiceHintProgressStore } from "@/store/voiceHintProgressStore"
import type { ChecklistItem } from "@/types/checklist"

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const AUTO_CHECK_RETRY_DELAY = 2000
const ECL_RESET_DELAY_MS = 3000

// ---------------------------------------------------------------------------
// Checklist runner
// ---------------------------------------------------------------------------

type ItemResult = "passed" | "failed" | "aborted"

class ChecklistRunner {
  private abortController: AbortController | null = null

  // ── Public API ────────────────────────────────────────────────────────────

  abort(): void {
    if (!this.abortController) return

    this.abortController.abort()
    this.abortController = null
    void clearEcamChecklist()
  }

  async execute(checklistId: string): Promise<void> {
    if (this.abortController) {
      this.abortController.abort()
      this.abortController = null
    }

    const store = useChecklistStore.getState()
    const checklist = getChecklistById(checklistId)
    if (!checklist) {
      store.setError(`Checklist "${checklistId}" not found`)
      return
    }

    store.setChecklist(checklist)

    const controller = new AbortController()
    this.abortController = controller
    const { signal } = controller

    const ecam = new EcamRun(signal)

    try {
      await ecam.open(checklist)
      const allPassed = await this.runItems(checklist.items, ecam, signal)
      await playSoundAndWait(checklist.completion)
      await ecam.complete()
      store.setExecutionState(allPassed ? "completed" : "error")
      this.onChecklistCompleted(checklist.id)
    } catch (err) {
      if (signal.aborted) {
        // If another checklist replaced this one, the status already belongs to the new checklist
        if (!this.abortController) store.setExecutionState("aborted")
      } else {
        store.setError(String(err))
      }
    } finally {
      // A replaced checklist can end after the new one starts, and must not clear the new one's controller
      if (this.abortController === controller) this.abortController = null
    }
  }

  // ── Normal-mode item iteration ────────────────────────────────────────────

  // Without "hold on incorrect" a failed item is skipped, so the checklist can end with one
  private async runItems(items: ChecklistItem[], ecam: EcamRun, signal: AbortSignal): Promise<boolean> {
    let allPassed = true
    for (let i = 0; i < items.length; i++) {
      signal.throwIfAborted()
      useChecklistStore.getState().setStepIndex(i)
      const result = await this.executeItem(items[i], i, signal)
      signal.throwIfAborted()
      const passed = result === "passed"
      await ecam.itemDone(items[i], passed)
      signal.throwIfAborted()
      if (!passed) allPassed = false
    }
    return allPassed
  }

  private async executeItem(item: ChecklistItem, index: number, signal: AbortSignal): Promise<ItemResult> {
    const { setStepStatus } = useChecklistStore.getState()
    setStepStatus(index, "active")

    if (!item.challenge) {
      const passed = await this.runAutoCheckItem(item, signal)
      setStepStatus(index, passed ? "complete" : "failed")
      return passed ? "passed" : "failed"
    }

    const result = await this.runInteractiveItem(item, signal)
    if (result === "aborted") return result // status left as "active"; execution is stopping anyway

    if (result === "failed") {
      setStepStatus(index, "failed")
      return result
    }

    if (item.copilot_response) {
      await playSoundAndWait(item.copilot_response)
    }

    setStepStatus(index, "complete")
    return result
  }

  // ── Auto-check phase (no challenge, validations only) ─────────────────────

  private async runAutoCheckItem(item: ChecklistItem, signal: AbortSignal): Promise<boolean> {
    if (!item.validations?.length) return true

    let called = false
    while (true) {
      signal.throwIfAborted()
      if (await findPassingRule(item.validations, "", signal)) return true

      // Said once, then waits for the switch
      if (!called) {
        called = true
        if (item.incorrect) await playSoundAndWait(item.incorrect)
      }

      if (!useSettingsStore.getState().holdOnIncorrect) return false
      await delay(AUTO_CHECK_RETRY_DELAY)
    }
  }

  // ── Normal interactive phase (challenge → speech response → confirmations) ─
  // A validated response still goes on to the takeoff/baro confirmation audio

  private async runInteractiveItem(item: ChecklistItem, signal: AbortSignal): Promise<ItemResult> {
    const responseList = item.response ?? []
    const hold = () => useSettingsStore.getState().holdOnIncorrect

    while (true) {
      signal.throwIfAborted()
      await playSoundAndWait(item.challenge!)
      signal.throwIfAborted()

      const spoken = await waitForValidResponse(item, responseList, signal)
      if (spoken === null) return "aborted"
      signal.throwIfAborted()

      if (item.validations?.length) {
        const rule = await findPassingRule(item.validations, spoken, signal)

        if (!rule) {
          await playSoundAndWait(item.incorrect ?? "are_you_sure.ogg")
          if (hold()) continue
          return "failed"
        }

        if (rule.copilot_response) {
          await playSoundAndWait(rule.copilot_response)
        }
      }

      await playReadback(item, spoken)
      return "passed"
    }
  }

  // ── Completion side-effects ───────────────────────────────────────────────

  private onChecklistCompleted(checklistId: string): void {
    useVoiceHintProgressStore.getState().recordChecklistCompleted(checklistId)
    if (checklistId === "secure_aircraft") {
      useVoiceHintProgressStore.getState().resetForColdGround()
    }
    if (checklistId === "parking" && !usePerformanceStore.getState().landing.securing) {
      useVoiceHintProgressStore.getState().resetForColdGround()
      void this.resetEcamChecklists()
    }
  }

  private async resetEcamChecklists(): Promise<void> {
    await delay(ECL_RESET_DELAY_MS)
    await executeFlow("reset_cl")
  }
}

// ---------------------------------------------------------------------------
// Module-level singleton + public API
// ---------------------------------------------------------------------------

const runner = new ChecklistRunner()

export const executeChecklist = (checklistId: string): Promise<void> => runner.execute(checklistId)
export const abortChecklist = (): void => runner.abort()
