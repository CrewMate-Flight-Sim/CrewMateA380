import { delay } from "@/lib/utils"
import { playSound } from "@/services/audio/playSounds"
import { moveFlapsLever } from "@/services/flapsLever"
import { useTelemetryStore } from "@/store/telemetryStore"

const FLAP_SPEED_LIMITS: Record<number, number> = {
  1: 263, // CONF 1
  2: 220, // CONF 2
  3: 196, // CONF 3
  4: 182 // CONF FULL
}

const SOUND_MAP: Record<number, string> = {
  0: "flaps_0.ogg",
  1: "flaps_1.ogg",
  2: "flaps_2.ogg",
  3: "flaps_3.ogg",
  4: "flaps_full.ogg"
}

export async function setFlaps(setting: number, skipAnnouncement = false) {
  try {
    const { telemetry } = useTelemetryStore.getState()
    const currentSpeed = telemetry?.ias ?? 0
    const isOnGround = telemetry?.onGround ?? 0

    const speedLimit = FLAP_SPEED_LIMITS[setting]

    if (speedLimit && currentSpeed > speedLimit) {
      playSound("check_speed.ogg")
      return
    }

    if (!isOnGround && !skipAnnouncement) {
      playSound("speed_checked.ogg")
      await delay(1000)
    }

    await moveFlapsLever(setting)

    await delay(1000)
    const sound = SOUND_MAP[setting]
    if (sound) playSound(sound)
  } catch (error) {
    console.error("[Flaps] Error setting flaps:", error)
  }
}
