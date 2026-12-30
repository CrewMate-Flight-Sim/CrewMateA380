import { emit } from "@tauri-apps/api/event"
import { getCurrentWindow } from "@tauri-apps/api/window"
import { useEffect, useRef, useState } from "react"

import { PlanField } from "@/components/PlanField"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/ui/native-select"
import { useCloseOnEscape } from "@/hooks/useCloseOnEscape"
import { usePerformanceStore } from "@/store/performanceStore"

const MISSED_ALT_MIN = 1000
const MISSED_ALT_MAX = 20000
const MISSED_ALT_STEP = 100

export function LandingWindow() {
  const { landing, setLandingData } = usePerformanceStore()
  const [isEditingMissed, setIsEditingMissed] = useState(false)
  const missedRef = useRef<HTMLInputElement>(null)

  useCloseOnEscape()

  useEffect(() => {
    getCurrentWindow()
      .show()
      .catch(() => {})
  }, [])

  // React's onWheel is passive and can't stop the browser's own number input scrolling
  useEffect(() => {
    const input = missedRef.current
    if (!input) return
    const handler = (e: WheelEvent) => e.preventDefault()
    input.addEventListener("wheel", handler, { passive: false })
    return () => input.removeEventListener("wheel", handler)
  }, [])

  const handleChange = (name: string, value: string | number | boolean) => {
    setLandingData({ [name]: value } as Partial<typeof landing>)
    emit("landing-updated", { ...landing, [name]: value })
  }

  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    handleChange(e.target.name, e.target.value)
  }

  const handleSwitchChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    handleChange(e.target.name, e.target.value === "on")
  }

  // Rounds too, so a typed 3550 steps to 3500 or 3600
  const handleMissedWheel = (deltaY: number) => {
    const step = deltaY > 0 ? -MISSED_ALT_STEP : MISSED_ALT_STEP
    const next = Math.round((landing.missedAltitude + step) / MISSED_ALT_STEP) * MISSED_ALT_STEP
    handleChange("missedAltitude", Math.max(MISSED_ALT_MIN, Math.min(MISSED_ALT_MAX, next)))
  }

  // A half-typed altitude is not a mistake yet
  const missedInvalid =
    landing.missedAltitude > MISSED_ALT_MAX || (!isEditingMissed && landing.missedAltitude < MISSED_ALT_MIN)

  return (
    <main className="flex h-screen flex-col gap-2.5 bg-background p-3.5 text-foreground">
      <div className="grid grid-cols-3 gap-x-2 gap-y-2.5">
        <PlanField id="flaps" label="Flaps">
          <NativeSelect id="flaps" name="flaps" value={landing.flaps} onChange={handleSelectChange}>
            <option value="3">3</option>
            <option value="Full">FULL</option>
          </NativeSelect>
        </PlanField>

        <PlanField
          id="missedAltitude"
          label="Missed alt"
          hint='Missed approach altitude in feet. The FO sets it when you say "set go around altitude".'
        >
          <Input
            ref={missedRef}
            type="number"
            min={MISSED_ALT_MIN}
            max={MISSED_ALT_MAX}
            id="missedAltitude"
            name="missedAltitude"
            value={landing.missedAltitude || ""}
            onChange={(e) => handleChange("missedAltitude", Number(e.target.value))}
            onFocus={() => setIsEditingMissed(true)}
            onBlur={() => setIsEditingMissed(false)}
            onWheel={(e) => handleMissedWheel(e.deltaY)}
            aria-invalid={missedInvalid}
            aria-describedby="missed-warning"
            className="font-semibold tabular-nums"
            placeholder="–"
          />
        </PlanField>

        <PlanField id="antiIce" label="Anti ice" hint="With ENG, the After Landing flow leaves the flaps down.">
          <NativeSelect id="antiIce" name="antiIce" value={landing.antiIce} onChange={handleSelectChange}>
            <option value="off">OFF</option>
            <option value="oneng">ENG</option>
          </NativeSelect>
        </PlanField>

        <PlanField
          id="ls"
          label="LS"
          hint="With ON, the FO selects the LS button. Use OFF for an RNP AR approach, for example."
        >
          <NativeSelect id="ls" name="ls" value={landing.ls ? "on" : "off"} onChange={handleSwitchChange}>
            <option value="off">OFF</option>
            <option value="on">ON</option>
          </NativeSelect>
        </PlanField>

        <PlanField id="apuStart" label="APU" hint="With AUTO, the FO starts the APU in the After Landing flow.">
          <NativeSelect id="apuStart" name="apuStart" value={landing.apuStart} onChange={handleSelectChange}>
            <option value="auto">AUTO</option>
            <option value="manual">MANUAL</option>
          </NativeSelect>
        </PlanField>

        <PlanField
          id="securing"
          label="Securing"
          hint="With OFF, the FO resets the checklists after the Parking checklist. Use ON if you will secure the aircraft."
        >
          <NativeSelect
            id="securing"
            name="securing"
            value={landing.securing ? "on" : "off"}
            onChange={handleSwitchChange}
          >
            <option value="off">OFF</option>
            <option value="on">ON</option>
          </NativeSelect>
        </PlanField>
      </div>

      <p id="missed-warning" aria-live="polite" className="h-4 text-[13px] leading-4 text-danger">
        {missedInvalid && `Missed approach: expected ${MISSED_ALT_MIN} to ${MISSED_ALT_MAX} ft.`}
      </p>

      <Button onClick={() => getCurrentWindow().close()} className="mt-auto w-full">
        Close
      </Button>
    </main>
  )
}
