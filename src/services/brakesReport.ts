import { simvarGet } from "@/api/simvarApi"
import { delay } from "@/lib/utils"
import { playSound, playSoundSequence } from "@/services/audio/playSounds"

// The A380 EFB maintenance page marks a gear's tyres as worn when its animation state hits 2
const TYRE_WORN = 2

// Standard MSFS/iniBuilds gear indexing: 0 = Nose, 1 = Left Wing, 2 = Right Wing, 3 = Left Body, 4 = Right Body
// (Verify 1/2/3/4 against the EFB diagram if left/right are swapped)
const NOSE_TYRES = ["INI_GEAR_0_TYRE_WEAR_ANIM"]
const LEFT_TYRES = ["INI_GEAR_1_TYRE_WEAR_ANIM", "INI_GEAR_3_TYRE_WEAR_ANIM"]
const RIGHT_TYRES = ["INI_GEAR_2_TYRE_WEAR_ANIM", "INI_GEAR_4_TYRE_WEAR_ANIM"]

// Walkaround order: nose gear, then left main (wing + body), then right main (wing + body)
const CHECKS: { lvars: string[]; limit: number; sound: string }[] = [
  { lvars: NOSE_TYRES, limit: TYRE_WORN, sound: "nose_tyre_worn.ogg" },
  { lvars: LEFT_TYRES, limit: TYRE_WORN, sound: "left_tyre_worn.ogg" },
  { lvars: RIGHT_TYRES, limit: TYRE_WORN, sound: "right_tyre_worn.ogg" }
]

const REREAD_DELAY_MS = 300

async function readWear(lvars: string[]): Promise<(number | null)[]> {
  const read = () => Promise.all(lvars.map((name) => simvarGet(`(L:${name})`).catch(() => null)))
  const first = await read()
  if (!first.includes(null)) return first
  // The first read of a variable only registers it and comes back empty
  await delay(REREAD_DELAY_MS)
  return read()
}

/** The FO's walkaround report at T-35: all good, or each worn gear and a call for maintenance. */
export async function reportBrakesAndTyres(): Promise<void> {
  const findings: string[] = []
  for (const check of CHECKS) {
    const values = await readWear(check.lvars)
    if (values.some((value) => value !== null && value >= check.limit)) {
      findings.push(check.sound)
    }
  }

  if (findings.length === 0) {
    await playSound("walkaround_completed.ogg")
    return
  }

  console.log(`[BrakesReport] Worn: ${findings.join(", ")}`)
  await playSoundSequence(["walkaround_findings.ogg", ...findings, "need_maintenance.ogg"])
}
