import { invoke } from "@tauri-apps/api/core"

import { delay } from "@/lib/utils"
import { useSettingsStore } from "@/store/settingsStore"

interface PlaySoundOptions {
  pack?: string
  volume?: number
}

export const playSound = async (filename: string, options?: PlaySoundOptions) => {
  try {
    const state = useSettingsStore.getState()
    const soundPack = options?.pack ?? state.soundPack
    const volume = options?.volume ?? state.soundVolume / 100
    await invoke("play_sound", {
      filename,
      pack: soundPack,
      volume
    })
  } catch (error) {
    console.error("[PlaySounds] Failed to play sound:", error)
  }
}

export const isSoundPlaying = async (): Promise<boolean> => {
  try {
    return await invoke<boolean>("is_audio_playing")
  } catch {
    return false
  }
}

const SOUND_POLL_INTERVAL_MS = 50
const SOUND_START_TIMEOUT_MS = 400

export const waitForSoundFinished = async (waitForStart = false): Promise<void> => {
  if (waitForStart) {
    const deadline = Date.now() + SOUND_START_TIMEOUT_MS
    while (!(await isSoundPlaying()) && Date.now() < deadline) {
      await delay(15)
    }
  }

  while (await isSoundPlaying()) {
    await delay(SOUND_POLL_INTERVAL_MS)
  }
}

export const playSoundAndWait = async (filename: string, options?: PlaySoundOptions): Promise<void> => {
  await waitForSoundFinished(false)
  await playSound(filename, options)
  await waitForSoundFinished(true)
}

export const playSoundSequence = async (filenames: string[], options?: PlaySoundOptions) => {
  try {
    await waitForSoundFinished(false)
    const state = useSettingsStore.getState()
    const soundPack = options?.pack ?? state.soundPack
    const volume = options?.volume ?? state.soundVolume / 100
    const files = filenames.map((filename) => ({ filename, pack: soundPack }))
    await invoke("play_sound_sequence", { files, volume })
    await waitForSoundFinished(true)
  } catch (error) {
    console.error("[PlaySounds] Failed to play sound sequence:", error)
  }
}
