import { EventEmitter } from "node:events"
import {
  afterEach,
  beforeEach,
  expect,
  test,
  vi,
} from "vitest"

const fixture = vi.hoisted(() => ({
  windows: [] as Array<{
    webContents: EventEmitter & {
      id: number
      mainFrame: { processId: number; routingId: number }
    }
    destroy: ReturnType<typeof vi.fn>
    isDestroyed: () => boolean
  }>,
  ipc: new Map<
    string,
    (...arguments_: unknown[]) => void
  >(),
  sockets: [] as Array<{ close: ReturnType<typeof vi.fn> }>,
  displayMediaHandler: null as
    | ((
        request: {
          frame: {
            processId: number
            routingId: number
          } | null
        },
        callback: (
          streams: Record<string, unknown>,
        ) => void,
      ) => void)
    | null,
  getSources:
    vi.fn<
      () => Promise<Array<{ id: string; name: string }>>
    >(),
  hasLoadFailure: false,
}))

vi.mock("electron", () => ({
  session: {
    fromPartition: () => ({
      setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn(),
      setDisplayMediaRequestHandler: (
        handler: typeof fixture.displayMediaHandler,
      ) => {
        fixture.displayMediaHandler = handler
      },
    }),
  },
  desktopCapturer: {
    getSources: () => fixture.getSources(),
  },
  ipcMain: {
    on: (
      channel: string,
      listener: (...arguments_: unknown[]) => void,
    ) => {
      fixture.ipc.set(channel, listener)
    },
  },
  BrowserWindow: class {
    isWindowDestroyed = false
    webContents = Object.assign(new EventEmitter(), {
      id: fixture.windows.length + 1,
      mainFrame: {
        processId: 100 + fixture.windows.length + 1,
        routingId: 200 + fixture.windows.length + 1,
      },
      setWindowOpenHandler: vi.fn(),
    })
    destroy = vi.fn(() => {
      this.isWindowDestroyed = true
    })
    isDestroyed = () => this.isWindowDestroyed
    loadFile = () =>
      fixture.hasLoadFailure
        ? Promise.reject(new Error("missing capture page"))
        : Promise.resolve()
    constructor() {
      fixture.windows.push(this)
    }
  },
}))

vi.mock("node:dgram", () => ({
  createSocket: () => {
    const socket = Object.assign(new EventEmitter(), {
      bind: vi.fn(),
      close: vi.fn(),
      send: vi.fn(),
    })
    fixture.sockets.push(socket)
    return socket
  },
}))

import {
  capturePcmChannel,
  captureStatusChannel,
} from "./ipcChannels.ts"
import { createPcAudioSender } from "./pcAudioSender.ts"
import { defaultPcAudioSettings } from "./pcAudioSettings.ts"

const settings = {
  ...defaultPcAudioSettings,
  isSending: true,
  host: "127.0.0.1",
  inputDeviceLabel: "Fixture input",
}
const createSender = (
  platform: NodeJS.Platform = "linux",
) =>
  createPcAudioSender({
    distDirectory: "/fixture",
    onStatusChanged: vi.fn(),
    log: vi.fn(),
    platform,
  })

const screenSource = {
  id: "screen:0:0",
  name: "Entire screen",
}

const requestDisplayMedia = async (windowIndex: number) => {
  const captureWindow = fixture.windows[windowIndex]
  if (!captureWindow || !fixture.displayMediaHandler) {
    throw new Error(
      "No capture window or display media handler",
    )
  }
  const granted = vi.fn()
  fixture.displayMediaHandler(
    { frame: captureWindow.webContents.mainFrame },
    granted,
  )
  await Promise.resolve()
  await Promise.resolve()
  return granted
}

beforeEach(() => {
  vi.useFakeTimers()
  fixture.windows.length = 0
  fixture.sockets.length = 0
  fixture.ipc.clear()
  fixture.displayMediaHandler = null
  fixture.getSources.mockReset()
  fixture.getSources.mockResolvedValue([screenSource])
  fixture.hasLoadFailure = false
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
})

test("retries a first launch that reports ready but never produces PCM", async () => {
  const sender = createSender()
  sender.apply(settings)
  await vi.advanceTimersByTimeAsync(0)
  const first = fixture.windows[0]
  if (!first) {
    throw new Error("No capture window")
  }
  fixture.ipc.get(captureStatusChannel)?.(
    { sender: first.webContents },
    {
      kind: "capturing",
      sourceLabel: "Fixture input",
    },
  )
  await vi.advanceTimersByTimeAsync(15000)
  expect(sender.readStatus().kind).toBe("failed")
  expect(first.destroy).toHaveBeenCalledOnce()
  expect(fixture.sockets[0]?.close).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(5000)
  expect(fixture.windows).toHaveLength(2)
  // Stale PCM from the first renderer cannot cancel the new attempt's timeout.
  fixture.ipc.get(capturePcmChannel)?.(
    { sender: first.webContents },
    new ArrayBuffer(1920),
  )
  await vi.advanceTimersByTimeAsync(15000)
  expect(sender.readStatus().kind).toBe("failed")
  sender.stop()
})

test("PCM silence counts as a working capture and disabling cancels retries", async () => {
  const sender = createSender()
  sender.apply(settings)
  await vi.advanceTimersByTimeAsync(0)
  fixture.ipc.get(capturePcmChannel)?.(
    { sender: fixture.windows[0]?.webContents },
    new ArrayBuffer(1920),
  )
  await vi.advanceTimersByTimeAsync(20000)
  expect(fixture.windows).toHaveLength(1)
  sender.apply({ ...settings, isSending: false })
  await vi.advanceTimersByTimeAsync(30000)
  expect(sender.readStatus().kind).toBe("off")
  expect(fixture.windows).toHaveLength(1)
})

test("a failed page load releases capture and retries, and stop cancels that retry", async () => {
  fixture.hasLoadFailure = true
  const sender = createSender()
  sender.apply(settings)
  await vi.advanceTimersByTimeAsync(0)
  expect(sender.readStatus()).toMatchObject({
    kind: "failed",
  })
  expect(fixture.windows[0]?.destroy).toHaveBeenCalledOnce()
  fixture.hasLoadFailure = false
  await vi.advanceTimersByTimeAsync(5000)
  expect(fixture.windows).toHaveLength(2)
  sender.stop()
  await vi.advanceTimersByTimeAsync(30000)
  expect(fixture.windows).toHaveLength(2)
})

test("Windows system audio grants loopback or loopbackWithMute and switches cleanly", async () => {
  const sender = createSender("win32")
  const systemSettings = {
    ...defaultPcAudioSettings,
    isSending: true,
    host: "127.0.0.1",
    inputDeviceLabel: null,
    isLocalSpeakersMuted: false,
  }
  sender.apply(systemSettings)
  await vi.advanceTimersByTimeAsync(0)
  const firstGrant = await requestDisplayMedia(0)
  expect(firstGrant).toHaveBeenCalledWith({
    video: screenSource,
    audio: "loopback",
  })
  fixture.ipc.get(captureStatusChannel)?.(
    { sender: fixture.windows[0]?.webContents },
    {
      kind: "capturing",
      sourceLabel: "everything this computer plays",
    },
  )
  expect(sender.readStatus()).toEqual({
    kind: "sending",
    sourceLabel: "everything this computer plays",
    destination: "127.0.0.1:6980",
    isLocalSpeakersMuted: false,
  })

  // Turning mute on destroys the unmuted capture and requests loopbackWithMute.
  sender.apply({
    ...systemSettings,
    isLocalSpeakersMuted: true,
  })
  await vi.advanceTimersByTimeAsync(0)
  expect(fixture.windows[0]?.destroy).toHaveBeenCalledOnce()
  expect(fixture.windows).toHaveLength(2)
  const secondGrant = await requestDisplayMedia(1)
  expect(secondGrant).toHaveBeenCalledWith({
    video: screenSource,
    audio: "loopbackWithMute",
  })
  fixture.ipc.get(captureStatusChannel)?.(
    { sender: fixture.windows[1]?.webContents },
    {
      kind: "capturing",
      sourceLabel: "everything this computer plays",
    },
  )
  expect(sender.readStatus()).toEqual({
    kind: "sending",
    sourceLabel: "everything this computer plays",
    destination: "127.0.0.1:6980",
    isLocalSpeakersMuted: true,
  })

  // Switching back to keep playing destroys the muted window so Chromium restores mute.
  sender.apply({
    ...systemSettings,
    isLocalSpeakersMuted: false,
  })
  await vi.advanceTimersByTimeAsync(0)
  expect(fixture.windows[1]?.destroy).toHaveBeenCalledOnce()
  expect(fixture.windows).toHaveLength(3)
  const thirdGrant = await requestDisplayMedia(2)
  expect(thirdGrant).toHaveBeenCalledWith({
    video: screenSource,
    audio: "loopback",
  })
  sender.stop()
  expect(fixture.windows[2]?.destroy).toHaveBeenCalledOnce()
})

test("stopping while muted cancels an in-flight display media request without granting mute", async () => {
  const deferred: {
    resolve: (
      sources: Array<{ id: string; name: string }>,
    ) => void
  } = { resolve: () => undefined }
  fixture.getSources.mockReturnValue(
    new Promise((resolve) => {
      deferred.resolve = resolve
    }),
  )
  const sender = createSender("win32")
  sender.apply({
    ...defaultPcAudioSettings,
    isSending: true,
    host: "127.0.0.1",
    inputDeviceLabel: null,
    isLocalSpeakersMuted: true,
  })
  await vi.advanceTimersByTimeAsync(0)
  const captureWindow = fixture.windows[0]
  if (!captureWindow || !fixture.displayMediaHandler) {
    throw new Error("No capture window or handler")
  }
  const granted = vi.fn()
  fixture.displayMediaHandler(
    { frame: captureWindow.webContents.mainFrame },
    granted,
  )
  sender.apply({
    ...defaultPcAudioSettings,
    isSending: false,
    host: "127.0.0.1",
    inputDeviceLabel: null,
    isLocalSpeakersMuted: true,
  })
  deferred.resolve([screenSource])
  await Promise.resolve()
  await Promise.resolve()
  expect(granted).toHaveBeenCalledWith({})
  expect(captureWindow.destroy).toHaveBeenCalledOnce()
})

test("input-device capture never grants loopbackWithMute and ignores speaker-mute toggles", async () => {
  const sender = createSender("win32")
  const inputSettings = {
    ...defaultPcAudioSettings,
    isSending: true,
    host: "127.0.0.1",
    inputDeviceLabel: "CABLE Output",
    isLocalSpeakersMuted: true,
  }
  sender.apply(inputSettings)
  await vi.advanceTimersByTimeAsync(0)
  const deniedGrant = await requestDisplayMedia(0)
  expect(deniedGrant).toHaveBeenCalledWith({})
  fixture.ipc.get(captureStatusChannel)?.(
    { sender: fixture.windows[0]?.webContents },
    {
      kind: "capturing",
      sourceLabel: "CABLE Output",
    },
  )
  expect(sender.readStatus()).toEqual({
    kind: "sending",
    sourceLabel: "CABLE Output",
    destination: "127.0.0.1:6980",
    isLocalSpeakersMuted: false,
  })

  // Changing the local-speaker flag does not disrupt an active input-device stream.
  sender.apply({
    ...inputSettings,
    isLocalSpeakersMuted: false,
  })
  await vi.advanceTimersByTimeAsync(0)
  expect(fixture.windows).toHaveLength(1)
  expect(fixture.windows[0]?.destroy).not.toHaveBeenCalled()
  sender.stop()
})

test("non-Windows refuses system-audio capture even when local speaker mute is set", async () => {
  const sender = createSender("linux")
  sender.apply({
    ...defaultPcAudioSettings,
    isSending: true,
    host: "127.0.0.1",
    inputDeviceLabel: null,
    isLocalSpeakersMuted: true,
  })
  await vi.advanceTimersByTimeAsync(0)
  expect(fixture.windows).toHaveLength(0)
  expect(sender.readStatus().kind).toBe("failed")
  sender.stop()
})
