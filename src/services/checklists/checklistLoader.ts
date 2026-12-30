import departureChange from "@/data/checklists/2022/10_departure_change.json"
import cockpitPrep from "@/data/checklists/2022/1_cockpit_preparation.json"
import beforeStart from "@/data/checklists/2022/2_before_start.json"
import afterStart from "@/data/checklists/2022/3_after_start.json"
import taxi from "@/data/checklists/2022/4_taxi.json"
import lineUp from "@/data/checklists/2022/5_lineup.json"
import approach from "@/data/checklists/2022/6_approach.json"
import landing from "@/data/checklists/2022/7_landing.json"
import parking from "@/data/checklists/2022/8_parking.json"
import secureAircraft from "@/data/checklists/2022/9_secure_aircraft.json"
import beforeStartBa from "@/data/checklists/ba/1_before_start.json"
import afterStartBa from "@/data/checklists/ba/2_after_start.json"
import beforeTakeoffBa from "@/data/checklists/ba/3_before_takeoff.json"
import approachBa from "@/data/checklists/ba/4_approach.json"
import landingBa from "@/data/checklists/ba/5_landing.json"
import parkingBa from "@/data/checklists/ba/6_parking.json"
import secureAircraftBa from "@/data/checklists/ba/7_secure_aircraft.json"
import beforeStartEmirates from "@/data/checklists/emirates/2_before_start.json"
import afterStartEmirates from "@/data/checklists/emirates/3_after_start.json"
import lineUpEmirates from "@/data/checklists/emirates/4_line_up.json"
import approachEmirates from "@/data/checklists/emirates/5_approach.json"
import afterLandingEmirates from "@/data/checklists/emirates/6_after_landing.json"
import parkingEmirates from "@/data/checklists/emirates/7_parking.json"
import beforeStartL61b from "@/data/checklists/l61b/1_before_start.json"
import afterStartL61b from "@/data/checklists/l61b/2_after_start.json"
import beforeTakeoffL61b from "@/data/checklists/l61b/3_before_takeoff.json"
import afterTakeoffL61b from "@/data/checklists/l61b/4_after_takeoff.json"
import approachL61b from "@/data/checklists/l61b/5_approach.json"
import landingL61b from "@/data/checklists/l61b/6_landing.json"
import afterLandingL61b from "@/data/checklists/l61b/7_after_landing.json"
import parkingL61b from "@/data/checklists/l61b/8_parking.json"
import secureAircraftL61b from "@/data/checklists/l61b/9_secure_aircraft.json"
import { useTelemetryStore } from "@/store/telemetryStore"
import type { Checklist } from "@/types/checklist"

export interface ChecklistSet {
  name: string
  checklists: Checklist[]
}

// Keyed by INI_CHECKLIST_VERSION. Checklists are in ECAM menu order, and each file lists every ECAM row: the ticking counts on both
const CHECKLIST_SETS: Record<number, ChecklistSet> = {
  0: {
    name: "Airbus Block 2",
    checklists: [
      beforeStartL61b,
      afterStartL61b,
      beforeTakeoffL61b,
      afterTakeoffL61b,
      approachL61b,
      landingL61b,
      afterLandingL61b,
      parkingL61b,
      secureAircraftL61b
    ] as Checklist[]
  },
  1: {
    name: "Airbus Block 7",
    checklists: [
      cockpitPrep,
      beforeStart,
      afterStart,
      taxi,
      lineUp,
      departureChange,
      approach,
      landing,
      parking,
      secureAircraft
    ] as Checklist[]
  },
  2: {
    name: "Emirates",
    checklists: [
      cockpitPrep,
      beforeStartEmirates,
      afterStartEmirates,
      taxi,
      lineUpEmirates,
      departureChange,
      approachEmirates,
      landing,
      afterLandingEmirates,
      parkingEmirates,
      secureAircraft
    ] as Checklist[]
  },
  3: {
    name: "British Airways",
    checklists: [
      beforeStartBa,
      afterStartBa,
      beforeTakeoffBa,
      afterTakeoffL61b,
      approachBa,
      landingBa,
      afterLandingL61b,
      parkingBa,
      secureAircraftBa
    ] as Checklist[]
  }
}

// Shown until the aircraft reports its own set
export const DEFAULT_CHECKLIST_SET = CHECKLIST_SETS[1]

export function getChecklistSet(version: number | null | undefined): ChecklistSet | undefined {
  return version == null ? undefined : CHECKLIST_SETS[version]
}

export function getActiveChecklistSet(): ChecklistSet | undefined {
  return getChecklistSet(useTelemetryStore.getState().telemetry?.iniChecklistVersion)
}
