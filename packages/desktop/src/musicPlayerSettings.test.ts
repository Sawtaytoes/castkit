import { describe, expect, test } from "vitest"
import {
  applyMusicPlayerChange,
  buildSendspinUrl,
  defaultMusicPlayerSettings,
  describeMusicPlayerStatus,
  readSavedMusicPlayerSettings,
} from "./musicPlayerSettings.ts"

const apply = ({
  current = defaultMusicPlayerSettings,
  change,
}: {
  current?: typeof defaultMusicPlayerSettings
  change: unknown
}) =>
  applyMusicPlayerChange({
    current,
    change,
    computerName: "DESK-PC",
    createPlayerId: () => "castkit-new",
  })

describe(readSavedMusicPlayerSettings.name, () => {
  test("a file from before this feature, or a damaged one, reads as off", () => {
    expect(readSavedMusicPlayerSettings(undefined)).toEqual(
      defaultMusicPlayerSettings,
    )
    expect(
      readSavedMusicPlayerSettings({
        isEnabled: true,
        delayMs: -4,
      }),
    ).toEqual(defaultMusicPlayerSettings)
    expect(defaultMusicPlayerSettings.isEnabled).toBe(false)
  })
})

describe(applyMusicPlayerChange.name, () => {
  test("turning it on gives the player an id and this computer's name", () => {
    expect(
      apply({
        change: { isEnabled: true, host: "192.0.2.1" },
      }),
    ).toEqual({
      settings: {
        ...defaultMusicPlayerSettings,
        isEnabled: true,
        host: "192.0.2.1",
        name: "DESK-PC",
        playerId: "castkit-new",
      },
    })
  })

  test("turning it off and on again keeps the same player", () => {
    const current = {
      ...defaultMusicPlayerSettings,
      host: "192.0.2.1",
      name: "Office",
      playerId: "castkit-first",
      delayMs: 40,
    }
    expect(
      apply({ current, change: { isEnabled: true } }),
    ).toEqual({ settings: { ...current, isEnabled: true } })
  })

  test("it cannot be turned on without an address", () => {
    expect(apply({ change: { isEnabled: true } })).toEqual({
      error:
        "Enter the address of the computer that runs Music Assistant.",
    })
  })

  test("a delay outside 0 to 5000 ms, a URL, and an unknown field are refused", () => {
    const refusals = [
      { delayMs: -1 },
      { delayMs: 5001 },
      { delayMs: 1.5 },
      { host: "http://192.0.2.1" },
      { playerId: "someone-else" },
      { volume: 100 },
      null,
    ].map((change) => apply({ change }))
    refusals.forEach((result) => {
      expect(result).toHaveProperty("error")
    })
  })
})

test("the address becomes Sendspin's own URL, with an IPv6 host in brackets", () => {
  expect(
    buildSendspinUrl({ host: "192.0.2.1", port: 8927 }),
  ).toBe("ws://192.0.2.1:8927/sendspin")
  expect(
    buildSendspinUrl({ host: "2001:db8::1", port: 9000 }),
  ).toBe("ws://[2001:db8::1]:9000/sendspin")
})

test("the status names the quality and the output while playing", () => {
  expect(
    describeMusicPlayerStatus({
      status: {
        kind: "playing",
        codec: "flac",
        sampleRate: 44100,
        bitDepth: 24,
        outputName: "Speakers",
      },
      name: "Office",
    }),
  ).toBe("Playing 24-bit, 44.1 kHz FLAC on Speakers.")
  expect(
    describeMusicPlayerStatus({
      status: { kind: "off" },
      name: "Office",
    }),
  ).toBeNull()
})
