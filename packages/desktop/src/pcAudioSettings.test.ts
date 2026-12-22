import { describe, expect, test } from "vitest"
import {
  applyPcAudioChange,
  canMuteLocalSpeakers,
  defaultPcAudioSettings,
  describePcAudioStatus,
  readSavedPcAudioSettings,
  resolveSystemAudioLoopbackMode,
} from "./pcAudioSettings.ts"

describe(readSavedPcAudioSettings.name, () => {
  test("a state file from before this feature reads as off", () => {
    expect(readSavedPcAudioSettings(undefined)).toEqual({
      isSending: false,
      host: "",
      port: 6980,
      streamName: "CastKit",
      inputDeviceLabel: null,
      isLocalSpeakersMuted: false,
    })
  })

  test("saved settings come back as they were", () => {
    const saved = {
      isSending: true,
      host: "music.local",
      port: 6981,
      streamName: "Desk PC",
      inputDeviceLabel:
        "CABLE Output (VB-Audio Virtual Cable)",
      isLocalSpeakersMuted: true,
    }
    expect(readSavedPcAudioSettings(saved)).toEqual(saved)
  })

  test("settings saved before local-speaker mute default to keeping speakers on", () => {
    expect(
      readSavedPcAudioSettings({
        isSending: true,
        host: "music.local",
        port: 6980,
        streamName: "CastKit",
        inputDeviceLabel: null,
      }),
    ).toEqual({
      isSending: true,
      host: "music.local",
      port: 6980,
      streamName: "CastKit",
      inputDeviceLabel: null,
      isLocalSpeakersMuted: false,
    })
  })

  test("settings that do not validate read as the defaults", () => {
    expect(
      readSavedPcAudioSettings({ port: 70000 }),
    ).toEqual(defaultPcAudioSettings)
  })
})

describe(applyPcAudioChange.name, () => {
  const current = {
    ...defaultPcAudioSettings,
    host: "music.local",
  }

  test("applies a change over the current settings", () => {
    expect(
      applyPcAudioChange({
        current,
        change: { isSending: true, port: 6990 },
      }),
    ).toEqual({
      settings: { ...current, isSending: true, port: 6990 },
    })
  })

  test("refuses to send with no address", () => {
    expect(
      applyPcAudioChange({
        current: defaultPcAudioSettings,
        change: { isSending: true },
      }),
    ).toHaveProperty("error")
  })

  test("refuses an address with a scheme or a port", () => {
    expect(
      applyPcAudioChange({
        current,
        change: { host: "http://music.local:8095" },
      }),
    ).toEqual({
      error:
        "Enter a host name or an IP address, without http:// or a port.",
    })
  })

  test("refuses a stream name VBAN cannot carry", () => {
    expect(
      applyPcAudioChange({
        current,
        change: {
          streamName: "A name that is far too long",
        },
      }),
    ).toHaveProperty("error")
  })

  test("refuses a field it does not know", () => {
    expect(
      applyPcAudioChange({
        current,
        change: { volume: 2 },
      }),
    ).toHaveProperty("error")
  })

  test("saves local speaker muting even while sending is off and no host is set", () => {
    expect(
      applyPcAudioChange({
        current: defaultPcAudioSettings,
        change: { isLocalSpeakersMuted: true },
      }),
    ).toEqual({
      settings: {
        ...defaultPcAudioSettings,
        isLocalSpeakersMuted: true,
      },
    })
  })

  test("refuses a non-boolean local speaker mute value", () => {
    expect(
      applyPcAudioChange({
        current,
        change: { isLocalSpeakersMuted: "yes" },
      }),
    ).toHaveProperty("error")
  })
})

describe(canMuteLocalSpeakers.name, () => {
  test("applies only to Windows system-audio capture", () => {
    expect(
      canMuteLocalSpeakers({
        platform: "win32",
        inputDeviceLabel: null,
      }),
    ).toBe(true)
    expect(
      canMuteLocalSpeakers({
        platform: "win32",
        inputDeviceLabel: "CABLE Output",
      }),
    ).toBe(false)
    expect(
      canMuteLocalSpeakers({
        platform: "linux",
        inputDeviceLabel: null,
      }),
    ).toBe(false)
    expect(
      canMuteLocalSpeakers({
        platform: "darwin",
        inputDeviceLabel: null,
      }),
    ).toBe(false)
  })
})

describe(resolveSystemAudioLoopbackMode.name, () => {
  test("chooses loopbackWithMute only when muting Windows system audio", () => {
    expect(
      resolveSystemAudioLoopbackMode({
        platform: "win32",
        settings: {
          inputDeviceLabel: null,
          isLocalSpeakersMuted: true,
        },
      }),
    ).toBe("loopbackWithMute")
    expect(
      resolveSystemAudioLoopbackMode({
        platform: "win32",
        settings: {
          inputDeviceLabel: null,
          isLocalSpeakersMuted: false,
        },
      }),
    ).toBe("loopback")
    expect(
      resolveSystemAudioLoopbackMode({
        platform: "win32",
        settings: {
          inputDeviceLabel: "CABLE Output",
          isLocalSpeakersMuted: true,
        },
      }),
    ).toBe("loopback")
    expect(
      resolveSystemAudioLoopbackMode({
        platform: "linux",
        settings: {
          inputDeviceLabel: null,
          isLocalSpeakersMuted: true,
        },
      }),
    ).toBe("loopback")
  })
})

describe(describePcAudioStatus.name, () => {
  test("says nothing while sending is off", () => {
    expect(
      describePcAudioStatus({ kind: "off" }),
    ).toBeNull()
  })

  test("names the source and the destination while sending", () => {
    expect(
      describePcAudioStatus({
        kind: "sending",
        sourceLabel: "everything this computer plays",
        destination: "music.local:6980",
        isLocalSpeakersMuted: false,
      }),
    ).toBe(
      "Sending everything this computer plays to music.local:6980.",
    )
  })

  test("notes when this computer's speakers are muted", () => {
    expect(
      describePcAudioStatus({
        kind: "sending",
        sourceLabel: "everything this computer plays",
        destination: "music.local:6980",
        isLocalSpeakersMuted: true,
      }),
    ).toBe(
      "Sending everything this computer plays to music.local:6980 (this computer's speakers muted).",
    )
  })
})
