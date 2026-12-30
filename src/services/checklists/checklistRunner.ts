import { delay } from "@/lib/utils"
import { playSoundAndWait } from "@/services/audio/playSounds"
import { findPassingRule } from "@/services/checklists/checklistChecks"
import { getActiveChecklistSet } from "@/services/checklists/checklistLoader"
import { playReadback } from "@/services/checklists/checklistReadbacks"
import { waitForValidResponse } from "@/services/checklists/checklistSpeech"
import { cancelEcamRun, type EcamRun, startEcamRun } from "@/services/ecamSync"
import { executeFlow } from "@/services/flows/flowRunner"
import { useChecklistStore } from "@/store/checklistStore"
import { usePerformanceStore } from "@/store/performanceStore"
import { useSettingsStore } from "@/store/settingsStore"
import { useVoiceHintProgressStore } from "@/store/voiceHintProgressStore"
import type { Checklist, ChecklistItem, ChecklistStepStatus } from "@/types/checklist"

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const AUTO_CHECK_RETRY_DELAY = 2000
const ECL_RESET_DELAY_MS = 3000

// ---------------------------------------------------------------------------
// Checklist runner
// ---------------------------------------------------------------------------

type ItemResult = "passed" | "failed" | "aborted"

// A checklist waiting at the line. Another one can run in between, so it keeps its own statuses
type PausedChecklist = {
  checklist: Checklist
  nextIndex: number
  stepStatuses: ChecklistStepStatus[]
  ecam: EcamRun | null
}

class ChecklistRunner {
  private abortController: AbortController | null = null
  private paused: PausedChecklist | null = null

  // ── Public API ────────────────────────────────────────────────────────────

  abort(): void {
    if (!this.abortController) {
      this.abortPaused()
      return
    }

    this.abortController.abort()
    this.abortController = null
    cancelEcamRun()
  }

  private abortPaused(): void {
    if (!this.paused) return
    this.paused = null

    const store = useChecklistStore.getState()
    if (store.executionState !== "paused") return
    store.setExecutionState("aborted")
    cancelEcamRun()
  }

  async execute(checklistId: string): Promise<void> {
    const set = getActiveChecklistSet()
    const checklist = set?.checklists.find((c) => c.id === checklistId)
    if (!checklist) {
      await this.refuse(set ? `The ${set.name} set has no such checklist` : "The aircraft's checklist set is unknown")
      return
    }

    if (this.paused?.checklist === checklist) this.paused = null
    useChecklistStore.getState().setChecklist(checklist)
    await this.run(checklist, 0, startEcamRun(checklist))
  }

  async continueBelowLine(): Promise<void> {
    if (!this.paused) return
    const { checklist, nextIndex, stepStatuses, ecam } = this.paused
    this.paused = null

    // The aircraft clears every box when the set changes, so start again from the top
    if (!getActiveChecklistSet()?.checklists.includes(checklist)) {
      await this.execute(checklist.id)
      return
    }

    useChecklistStore.getState().resumeChecklist(checklist, stepStatuses)
    await this.run(checklist, nextIndex, startEcamRun(checklist, ecam))
  }

  private async refuse(reason: string): Promise<void> {
    const store = useChecklistStore.getState()
    store.reset()
    store.setError(reason)
    await playSoundAndWait("are_you_sure.ogg")
  }

  private async run(checklist: Checklist, start: number, ecam: EcamRun | null): Promise<void> {
    this.abortController?.abort()

    const store = useChecklistStore.getState()
    const failedAboveLine = store.stepStatuses.includes("failed")
    const lineIndex = checklist.items.findIndex((item, i) => i > start && item.below_line)
    const end = lineIndex === -1 ? checklist.items.length : lineIndex

    const controller = new AbortController()
    this.abortController = controller
    const { signal } = controller

    try {
      const itemsPassed = await this.runItems(checklist.items, start, end, signal, (index) => ecam?.tick(index))
      const allPassed = itemsPassed && !failedAboveLine

      if (end < checklist.items.length) {
        await playSoundAndWait("down_to_the_line.ogg")
        signal.throwIfAborted()
        const { stepStatuses } = useChecklistStore.getState()
        this.paused = { checklist, nextIndex: end, stepStatuses, ecam }
        store.setExecutionState("paused")
        return
      }

      await playSoundAndWait(checklist.completion)
      signal.throwIfAborted()
      const ecamFinished = ecam?.finish(allPassed)
      store.setExecutionState(allPassed ? "completed" : "error")
      this.onChecklistCompleted(checklist.id, ecamFinished)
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
  private async runItems(
    items: ChecklistItem[],
    start: number,
    end: number,
    signal: AbortSignal,
    tickEcam: (index: number) => void
  ): Promise<boolean> {
    let allPassed = true
    for (let i = start; i < end; i++) {
      signal.throwIfAborted()
      useChecklistStore.getState().setStepIndex(i)
      const result = await this.executeItem(items[i], i, signal)
      signal.throwIfAborted()
      if (result !== "passed") allPassed = false
      // The aircraft ticks items without a challenge itself
      else if (items[i].challenge) tickEcam(i)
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

  private onChecklistCompleted(checklistId: string, ecamFinished?: Promise<void>): void {
    useVoiceHintProgressStore.getState().recordChecklistCompleted(checklistId)
    if (checklistId === "secure_aircraft") {
      useVoiceHintProgressStore.getState().resetForColdGround()
    }
    if (checklistId === "parking" && !usePerformanceStore.getState().landing.securing) {
      useVoiceHintProgressStore.getState().resetForColdGround()
      if (ecamFinished) void this.resetEcamChecklists(ecamFinished)
    }
  }

  private async resetEcamChecklists(ecamFinished: Promise<void>): Promise<void> {
    await ecamFinished
    await delay(ECL_RESET_DELAY_MS)
    await executeFlow("reset_cl")
  }
}

// ---------------------------------------------------------------------------
// Module-level singleton + public API
// ---------------------------------------------------------------------------

const runner = new ChecklistRunner()

export const executeChecklist = (checklistId: string): Promise<void> => runner.execute(checklistId)
export const continueChecklist = (): Promise<void> => runner.continueBelowLine()
export const abortChecklist = (): void => runner.abort()
