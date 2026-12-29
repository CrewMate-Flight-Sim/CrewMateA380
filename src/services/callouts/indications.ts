import type { Telemetry } from "@/store/telemetryStore"

// Idle reverse reads -0.055 and forward idle +0.016, so this sits between them
const REVERSE_LEVER_THRESHOLD = -0.02

export const isReverseSelected = (t: Telemetry) =>
  t.throttleLever1 < REVERSE_LEVER_THRESHOLD || t.throttleLever2 < REVERSE_LEVER_THRESHOLD

export const brakesApplied = (t: Telemetry, minPosition: number) =>
  t.brakeLeftPosition > minPosition || t.brakeRightPosition > minPosition
