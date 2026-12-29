import { setLvar } from "@/api/simvarApi"
import { delay } from "@/lib/utils"
import { useVoiceHintProgressStore } from "@/store/voiceHintProgressStore"
import type { Checklist, ChecklistItem } from "@/types/checklist"

const KEY_PRESS_MS = 150
const CURSOR_MOVE_MS = 200
const REDRAW_MS = 300
// More rows than any ECAM checklist has, the cursor stops at the last one
const ROWS_TO_BOTTOM = 12

async function pressEcamButton(lvar: string, label: string): Promise<void> {
  await setLvar(1, lvar, label)
  await delay(KEY_PRESS_MS)
  await setLvar(0, lvar, label)
}

const pressTick = () => pressEcamButton("INI_ECAM_TICK", "ECAM tick")

async function moveCursorDown(): Promise<void> {
  await pressEcamButton("INI_ECAM_WHEEL_L_MINUS_COMMAND", "ECAM down")
  await delay(CURSOR_MOVE_MS)
}

async function moveCursorUp(): Promise<void> {
  await pressEcamButton("INI_ECAM_WHEEL_L_PLUS_COMMAND", "ECAM up")
  await delay(CURSOR_MOVE_MS)
}

// The menu opens on the first unfinished checklist, which sits above Departure Change until line-up
function rowsToDepartureChange(): number {
  const { lastCompletedChecklistId } = useVoiceHintProgressStore.getState()
  if (lastCompletedChecklistId === "after_start") return 2
  return lastCompletedChecklistId === "taxi" ? 1 : 0
}

// One checklist on the ECAM
export class EcamRun {
  // Once an item failed its box stays open and the cursor needs moving by hand
  private itemFailed = false

  constructor(private readonly signal: AbortSignal) {}

  async open(checklist: Checklist): Promise<void> {
    await pressEcamButton("INI_ECAM_CHECKLIST_LEFT", "ECAM checklist")
    await delay(REDRAW_MS)

    if (checklist.id === "departure_change") {
      const rows = rowsToDepartureChange()
      for (let i = 0; i < rows; i++) await moveCursorDown()
    }

    this.signal.throwIfAborted()
    await pressTick()
    await delay(REDRAW_MS)
  }

  async itemDone(item: ChecklistItem, passed: boolean): Promise<void> {
    if (!passed) this.itemFailed = true
    // The cursor skips sensed items after a tick, but not after a failed item
    if (passed && item.challenge) await pressTick()
    else if (this.itemFailed) await moveCursorDown()
  }

  async complete(): Promise<void> {
    await delay(REDRAW_MS)
    this.signal.throwIfAborted()
    if (this.itemFailed) await this.moveToChecklistComplete()
    await pressTick()
  }

  // C/L COMPLETE is always the row above RESET, which is the last one
  private async moveToChecklistComplete(): Promise<void> {
    for (let i = 0; i < ROWS_TO_BOTTOM; i++) {
      this.signal.throwIfAborted()
      await moveCursorDown()
    }
    await moveCursorUp()
    this.signal.throwIfAborted()
  }
}

export async function clearEcamChecklist(): Promise<void> {
  await pressEcamButton("PUSH_ECAM_CLR", "ECAM clear")
  await delay(REDRAW_MS)
  await pressEcamButton("PUSH_ECAM_CLR", "ECAM clear")
}
