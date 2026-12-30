import departureChange from "@/data/checklists/10_departure_change.json"
import cockpitPrep from "@/data/checklists/1_cockpit_preparation.json"
import beforeStart from "@/data/checklists/2_before_start.json"
import afterStart from "@/data/checklists/3_after_start.json"
import taxi from "@/data/checklists/4_taxi.json"
import lineUp from "@/data/checklists/5_lineup.json"
import approach from "@/data/checklists/6_approach.json"
import landing from "@/data/checklists/7_landing.json"
import parking from "@/data/checklists/8_parking.json"
import secureAircraft from "@/data/checklists/9_secure_aircraft.json"
import afterStartBa from "@/data/checklists/ba/after_start.json"
import approachBa from "@/data/checklists/ba/approach.json"
import beforeStartBa from "@/data/checklists/ba/before_start.json"
import beforeTakeoffBa from "@/data/checklists/ba/before_takeoff.json"
import landingBa from "@/data/checklists/ba/landing.json"
import parkingBa from "@/data/checklists/ba/parking.json"
import secureAircraftBa from "@/data/checklists/ba/secure_aircraft.json"
import afterLandingEmirates from "@/data/checklists/emirates/after_landing.json"
import afterStartEmirates from "@/data/checklists/emirates/after_start.json"
import approachEmirates from "@/data/checklists/emirates/approach.json"
import beforeStartEmirates from "@/data/checklists/emirates/before_start.json"
import lineUpEmirates from "@/data/checklists/emirates/line_up.json"
import parkingEmirates from "@/data/checklists/emirates/parking.json"
import afterLandingL61b from "@/data/checklists/l61b/after_landing.json"
import afterStartL61b from "@/data/checklists/l61b/after_start.json"
import afterTakeoffL61b from "@/data/checklists/l61b/after_takeoff.json"
import approachL61b from "@/data/checklists/l61b/approach.json"
import beforeStartL61b from "@/data/checklists/l61b/before_start.json"
import beforeTakeoffL61b from "@/data/checklists/l61b/before_takeoff.json"
import landingL61b from "@/data/checklists/l61b/landing.json"
import parkingL61b from "@/data/checklists/l61b/parking.json"
import secureAircraftL61b from "@/data/checklists/l61b/secure_aircraft.json"
import { useTelemetryStore } from "@/store/telemetryStore"
import type { Checklist } from "@/types/checklist"

export interface ChecklistSet {
  name: string
  checklists: Checklist[]
}

// Keyed by INI_CHECKLIST_VERSION. Checklists are in ECAM menu order, and each file lists every ECAM row: the ticking counts on both
const CHECKLIST_SETS: Record<number, ChecklistSet> = {
  0: {
    name: "L61b",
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
