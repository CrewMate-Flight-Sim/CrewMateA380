import { useEffect, useState } from "react"

import { RunRow } from "@/components/RunRow"
import { DEFAULT_CHECKLIST_SET, getChecklistSet } from "@/services/checklists/checklistLoader"
import { abortChecklist, executeChecklist } from "@/services/checklists/checklistRunner"
import { useChecklistStore } from "@/store/checklistStore"
import { useTelemetryStore } from "@/store/telemetryStore"

export function ChecklistPanel({ disabled }: { disabled: boolean }) {
  const currentChecklist = useChecklistStore((s) => s.currentChecklist)
  const isRunning = useChecklistStore((s) => s.executionState === "running")
  const set = useTelemetryStore((s) => getChecklistSet(s.telemetry?.iniChecklistVersion)) ?? DEFAULT_CHECKLIST_SET
  const [pickedId, setPickedId] = useState(set.checklists[0].id)
  // The picked checklist may not exist in the set the aircraft uses now
  const selectedId = set.checklists.some((c) => c.id === pickedId) ? pickedId : set.checklists[0].id

  useEffect(() => {
    if (currentChecklist) setPickedId(currentChecklist.id)
  }, [currentChecklist])

  return (
    <RunRow
      label="Checklist"
      value={selectedId}
      running={isRunning}
      disabled={disabled}
      onChange={setPickedId}
      onRun={() => executeChecklist(selectedId)}
      onStop={abortChecklist}
    >
      <optgroup label={set.name}>
        {set.checklists.map((cl) => (
          <option key={cl.id} value={cl.id}>
            {cl.name}
          </option>
        ))}
      </optgroup>
    </RunRow>
  )
}
