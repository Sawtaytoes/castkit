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
    webContents: EventEmitter & { id: number }
    destroy: ReturnType<typeof vi.fn>
  }>,
  ipc: new Map<
    string,
    (...arguments_: unknown[]) => void
  >(),
  sockets: [] as Array<{ close: ReturnType<typeof vi.fn> }>,
  hasLoadFailure: false,
}))

vi.mock("electron", () => ({
  session: {
    fromPartition: () => ({
      setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn(),
      setDisplayMediaRequestHandler: vi.fn(),
    }),
  },
  desktopCapturer: { getSources: vi.fn() },
  ipcMain: {
    on: (
      channel: string,
      listener: (...arguments_: unknown[]) => void,
    ) => {
      fixture.ipc.set(channel, listener)
    },
  },
  BrowserWindow: class {
    webContents = Object.assign(new EventEmitter(), {
      id: fixture.windows.length + 1,
      setWindowOpenHandler: vi.fn(),
    })
    destroy = vi.fn()
    isDestroyed = () => false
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
const createSender = () =>
  createPcAudioSender({
    distDirectory: "/fixture",
    onStatusChanged: vi.fn(),
    log: vi.fn(),
  })

beforeEach(() => {
  vi.useFakeTimers()
  fixture.windows.length = 0
  fixture.sockets.length = 0
  fixture.ipc.clear()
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
