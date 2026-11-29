import { describe, expect, test } from "vitest"
import {
  getIsReadyToRestartForUpdate,
  IDLE_SECONDS_BEFORE_RESTART,
  IDLE_SECONDS_BEFORE_RESTART_WHILE_SENDING_AUDIO,
} from "./selfUpdateRestart.ts"

describe("getIsReadyToRestartForUpdate", () => {
  test("waits while the computer is in use", () => {
    expect(
      getIsReadyToRestartForUpdate({
        idleSeconds: IDLE_SECONDS_BEFORE_RESTART - 1,
        isLocked: false,
        isSendingPcAudio: false,
      }),
    ).toBe(false)
  })

  test("restarts after 15 minutes with no input, or at once when locked", () => {
    expect(
      getIsReadyToRestartForUpdate({
        idleSeconds: IDLE_SECONDS_BEFORE_RESTART,
        isLocked: false,
        isSendingPcAudio: false,
      }),
    ).toBe(true)
    expect(
      getIsReadyToRestartForUpdate({
        idleSeconds: 0,
        isLocked: true,
        isSendingPcAudio: false,
      }),
    ).toBe(true)
  })

  test("waits 3 hours while this computer's audio is being sent, locked or not", () => {
    expect(
      getIsReadyToRestartForUpdate({
        idleSeconds:
          IDLE_SECONDS_BEFORE_RESTART_WHILE_SENDING_AUDIO -
          1,
        isLocked: true,
        isSendingPcAudio: true,
      }),
    ).toBe(false)
    expect(
      getIsReadyToRestartForUpdate({
        idleSeconds:
          IDLE_SECONDS_BEFORE_RESTART_WHILE_SENDING_AUDIO,
        isLocked: false,
        isSendingPcAudio: true,
      }),
    ).toBe(true)
  })
})
