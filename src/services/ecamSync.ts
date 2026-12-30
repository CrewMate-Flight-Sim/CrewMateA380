import { readSimvar, setLvar } from "@/api/simvarApi"
import { delay } from "@/lib/utils"
import { getActiveChecklistSet } from "@/services/checklists/checklistLoader"
import { useTelemetryStore } from "@/store/telemetryStore"
import type { Checklist } from "@/types/checklist"

const KEY_PRESS_MS = 150
const REDRAW_MS = 300
const WHEEL_PRESS_MS = 100
const WHEEL_GAP_MS = 100
// After C/L COMPLETE the ECAM ignores the C/L key until it has closed the checklist
const CLOSE_MS = 2500

// Deferred procedures add up to four rows to the menu, from just above Approach
const MAX_DEFERRED_ROWS = 4
const FIRST_ROW_AFTER_DEFERRED = "approach"
// The aircraft marks Departure Change complete itself after this flight phase
const LAST_PHASE_WITH_DEPARTURE_CHANGE = 6

async function pressEcamButton(lvar: string, label: string, holdMs = KEY_PRESS_MS): Promise<void> {
  await setLvar(1, lvar, label)
  await delay(holdMs)
  await setLvar(0, lvar, label)
}

async function pressAndRedraw(lvar: string, label: string): Promise<void> {
  await pressEcamButton(lvar, label)
  await delay(REDRAW_MS)
}

const pressTick = () => pressAndRedraw("INI_ECAM_TICK", "ECAM tick")

// ---------------------------------------------------------------------------
// One checklist on the ECAM
// ---------------------------------------------------------------------------

export class EcamRun {
  private queue: Promise<void> = Promise.resolve()
  private readonly controller = new AbortController()
  private finished = false
  // The row the cursor is on, or null when only the ECAM knows
  private cursor: number | null = null

  constructor(
    private readonly checklist: Checklist,
    private readonly menu: Checklist[],
    // Boxes ticked last time make the cursor jump further than the next row
    readonly reopened: boolean,
    replaced: EcamRun | null
  ) {
    this.enqueue(async () => {
      // Wait for the replaced checklist to finish pressing
      await replaced?.queue
      await this.open()
    })
  }

  // C/L COMPLETE is the row below the last item, and RESET the one below that
  private get completeRow(): number {
    return this.checklist.items.length
  }

  tick(row: number): void {
    this.enqueue(async () => {
      await this.moveTo(row)
      await pressTick()
      // The cursor jumps to the next open row, which a sensed item may or may not be
      const next = this.checklist.items[row + 1]
      const nextIsHandTicked = next?.challenge !== undefined && !next.may_be_sensed
      const wasTicked = !this.checklist.items[row].may_be_sensed
      this.cursor = wasTicked && nextIsHandTicked && !this.reopened ? row + 1 : null
    })
  }

  // C/L COMPLETE accepts open items, so a checklist with a failed item stays open
  finish(allPassed: boolean): Promise<void> {
    this.finished = true
    if (allPassed) {
      this.enqueue(async () => {
        await this.moveTo(this.completeRow)
        await pressTick()
        unfinishedIds.delete(this.checklist.id)
        finishedIds.add(this.checklist.id)
        await delay(CLOSE_MS)
      })
    }
    return this.queue
  }

  // A finished checklist still gets its last presses if the next one starts
  stop(): void {
    if (!this.finished) this.controller.abort()
  }

  cancel(): void {
    this.controller.abort()
    this.queue = this.queue.then(clearEcam)
  }

  // If this fails the ticking stops, but the spoken checklist carries on
  private enqueue(step: () => Promise<void>): void {
    this.queue = this.queue.then(async () => {
      const { signal } = this.controller
      if (signal.aborted) return
      try {
        await step()
      } catch (err) {
        if (signal.aborted) return
        this.controller.abort()
        console.warn("[EcamSync] Stopped ticking the ECAM:", err)
      }
    })
  }

  private async open(): Promise<void> {
    unfinishedIds.add(this.checklist.id)
    await pressAndRedraw("INI_ECAM_CHECKLIST_LEFT", "ECAM checklist")

    await this.moveToMenuRow(this.menu.indexOf(this.checklist))
    await pressTick()
    console.log(`[EcamSync] Opened "${this.checklist.name}" on the ECAM`)
  }

  // The menu opens on the first unfinished checklist, so only count from an end when CrewMate can't tell which one that is
  private async moveToMenuRow(row: number): Promise<void> {
    const firstUnfinished = await findFirstUnfinishedRow(this.menu)
    if (firstUnfinished > 0 && row >= firstUnfinished) {
      await this.turnWheel(row - firstUnfinished)
      return
    }

    // Asking for a finished checklist again can mean a new flight
    if (finishedIds.has(this.checklist.id)) forgetFinishedChecklists()
    const aboveDeferred = row < this.menu.findIndex((c) => c.id === FIRST_ROW_AFTER_DEFERRED)
    await this.moveFromEnd(row, this.menu.length - 1, aboveDeferred, MAX_DEFERRED_ROWS)
  }

  private async moveTo(row: number): Promise<void> {
    if (this.cursor === null) {
      const resetRow = this.completeRow + 1
      await this.moveFromEnd(row, resetRow, row < resetRow / 2)
    } else {
      await this.turnWheel(row - this.cursor)
    }
    this.cursor = row
  }

  // The cursor stops at both ends, so counting from one works wherever it was
  private async moveFromEnd(row: number, lastRow: number, fromTop: boolean, extraRows = 0): Promise<void> {
    const allRows = lastRow + extraRows
    await this.turnWheel(fromTop ? -allRows : allRows)
    await this.turnWheel(fromTop ? row : row - lastRow)
  }

  // Positive is down
  private async turnWheel(rows: number): Promise<void> {
    const lvar = rows > 0 ? "INI_ECAM_WHEEL_L_MINUS_COMMAND" : "INI_ECAM_WHEEL_L_PLUS_COMMAND"
    for (let i = 0; i < Math.abs(rows); i++) {
      this.controller.signal.throwIfAborted()
      await pressEcamButton(lvar, "ECAM wheel", WHEEL_PRESS_MS)
      await delay(WHEEL_GAP_MS)
    }
    this.controller.signal.throwIfAborted()
  }
}

async function clearEcam(): Promise<void> {
  await pressAndRedraw("PUSH_ECAM_CLR", "ECAM clear")
  await pressEcamButton("PUSH_ECAM_CLR", "ECAM clear")
}

let currentRun: EcamRun | null = null
const unfinishedIds = new Set<string>()
const finishedIds = new Set<string>()

export function forgetFinishedChecklists(): void {
  finishedIds.clear()
  unfinishedIds.clear()
}

async function findFirstUnfinishedRow(menu: Checklist[]): Promise<number> {
  const phase = await readSimvar("(L:INI_EWD_FLIGHT_PHASE)")
  const autoCompleted = phase !== null && phase > LAST_PHASE_WITH_DEPARTURE_CHANGE
  return menu.findIndex((c) => !finishedIds.has(c.id) && !(autoCompleted && c.id === "departure_change"))
}

// A new flight or another checklist set starts with every box open
useTelemetryStore.subscribe(({ telemetry }, previous) => {
  if (telemetry?.iniChecklistVersion !== previous.telemetry?.iniChecklistVersion) forgetFinishedChecklists()
})

// The part below the line passes the run from above it, because only that one knows if there were older ticks
export function startEcamRun(checklist: Checklist, aboveLine?: EcamRun | null): EcamRun | null {
  const replaced = currentRun
  replaced?.stop()

  const menu = getActiveChecklistSet()?.checklists ?? []
  const reopened = aboveLine?.reopened ?? unfinishedIds.has(checklist.id)
  currentRun = new EcamRun(checklist, menu, reopened, replaced)
  return currentRun
}

export function cancelEcamRun(): void {
  currentRun?.cancel()
}
