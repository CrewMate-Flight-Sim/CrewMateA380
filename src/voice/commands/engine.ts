import { setLvar, simvarGet } from "@/api/simvarApi"
import { delay } from "@/lib/utils"
import { executeFlow } from "@/services/flows/flowRunner"

export async function setIgnKnob(position: number) {
  await setLvar(position, "INI_IGNITION_KNOB", "ignition knob")
}

async function monitorEnginesStart(engA: number, engB: number) {
  // Polling for up to 90 seconds (pair start takes slightly longer than a single engine)
  for (let i = 0; i < 900; i++) {
    const n1A = await simvarGet(`(A:TURB ENG N1:${engA},Percent)`)
    const n1B = await simvarGet(`(A:TURB ENG N1:${engB},Percent)`)

    // Trigger flow once BOTH engines hit the stabilized N1 window
    if (n1A !== null && n1A >= 21 && n1B !== null && n1B >= 21) {
      executeFlow("after_start_remaining")
      break
    }
    await delay(100)
  }
}

export async function startOuterEngines(position: number) {
  const ok1 = await setLvar(position, "INI_MIXTURE_RATIO1_HANDLE", "engine 1 master")
  await delay(500)
  const ok4 = await setLvar(position, "INI_MIXTURE_RATIO4_HANDLE", "engine 4 master")

  if (ok1 && ok4 && position === 1) {
    monitorEnginesStart(1, 4)
  }
}

export async function startInnerEngines(position: number) {
  const ok2 = await setLvar(position, "INI_MIXTURE_RATIO2_HANDLE", "engine 2 master")
  await delay(500)
  const ok3 = await setLvar(position, "INI_MIXTURE_RATIO3_HANDLE", "engine 3 master")

  if (ok2 && ok3 && position === 1) {
    monitorEnginesStart(2, 3)
  }
}
