import { gsxClient } from "@/api/gsxApi"
import { setLvar } from "@/api/simvarApi"

gsxClient.connect()

export async function setGPU(on: boolean) {
  const state = on ? 1 : 0
  await setLvar(state, "INI_GPU_AVAIL", "GPU 1")
  await setLvar(state, "INI_GPU2_AVAIL", "GPU 2")
}

export async function setASU(on: boolean) {
  await setLvar(on ? 1 : 0, "INI_ASU_AVAIL", "ASU")
}

export async function setACU(on: boolean) {
  await setLvar(on ? 1 : 0, "INI_ACU_AVAIL", "ACU")
}

export async function disconnectAllGround() {
  await setGPU(false)
  await setASU(false)
  await setACU(false)
}

export async function callPushback() {
  try {
    await gsxClient.triggerService("Departure")
  } catch (error) {
    console.error("[GroundServices] Failed to call GSX pushback:", error)
  }
}
