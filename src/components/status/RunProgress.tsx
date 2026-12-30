import { Message, Phrases, Progress } from "@/components/status/StatusParts"
import { Button } from "@/components/ui/button"
import { continueChecklist } from "@/services/checklists/checklistRunner"
import { getDisplayResponses } from "@/services/voiceHints/checklistResponseHelper"
import type { VoiceHintPhase } from "@/services/voiceHints/voiceHintResolver"
import type { Checklist } from "@/types/checklist"
import type { Flow } from "@/types/flow"

type FlowProgressProps = { flow: Flow; index: number; hints: VoiceHintPhase | null }

export function FlowProgress({ flow, index, hints }: FlowProgressProps) {
  return (
    <>
      <Progress title={flow.steps[index].label} index={index} total={flow.steps.length} />
      <p className="truncate text-[13px] text-muted-foreground">{flow.name}</p>
      <Phrases phase={hints} />
    </>
  )
}

type ChecklistProgressProps = {
  checklist: Checklist
  index: number
  // A flow can run at the same time and gets one line under the item
  flowLine: string | null
  hints: VoiceHintPhase | null
}

export function ChecklistProgress({ checklist, index, flowLine, hints }: ChecklistProgressProps) {
  return (
    <>
      <Progress title={checklist.items[index].label} index={index} total={checklist.items.length} />
      {flowLine && <p className="truncate text-[13px] text-muted-foreground">{flowLine}</p>}
      {getDisplayResponses(checklist.items[index]).length === 0 ? (
        <p className="text-[13px] text-muted-foreground">The FO is checking this alone.</p>
      ) : (
        <Phrases phase={hints} />
      )}
    </>
  )
}

// Other commands work here, so the usual hints show too
export function ChecklistAtLine({ checklist, hints }: { checklist: Checklist; hints: VoiceHintPhase | null }) {
  return (
    <>
      <Message title={`${checklist.name}: at the line`} text={'Say "below the line" when you are ready.'} />
      <Phrases phase={hints} />
      <Button
        variant="secondary"
        onClick={() => void continueChecklist()}
        className="h-7 self-start px-2.5 text-[13px] shadow-none"
      >
        Continue
      </Button>
    </>
  )
}

export function ControlsCheckProgress({ step }: { step: { label: string; index: number; total: number } }) {
  return (
    <>
      <Progress title={step.label} index={step.index} total={step.total} />
      <p className="text-[13px] text-muted-foreground">
        Your flight controls check. The FO calls each position as you reach it.
      </p>
    </>
  )
}
