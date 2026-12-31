import { mkdtempSync, writeFileSync } from "node:fs"
import type { Server as HttpServer } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { CommandHandler } from "@castkit/shared/mqtt/publisher"
import { serve } from "@hono/node-server"
import { Hono } from "hono"
import { afterEach, expect, test, vi } from "vitest"
import { loadConfig } from "../config/env.ts"
import {
  type BrowserModePlatform,
  createBrowserMode,
} from "./browserMode.ts"

/** How a touch, a spoken command, and the switch hold a display. */

const DEVICE_ID = "dev-touch"
const cleanups: (() => void)[] = []
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => {
    cleanup()
  })
})

const createFixture = async () => {
  const devicesFile = join(
    mkdtempSync(join(tmpdir(), "castkit-view-hold-test-")),
    "devices.json",
  )
  writeFileSync(
    devicesFile,
    JSON.stringify([
      {
        renderer: "browser",
        id: DEVICE_ID,
        label: "Dev Touch",
        mac: "aa:bb:cc:dd:ee:04",
        width: 480,
        height: 480,
        hasTouch: true,
      },
    ]),
  )
  const viewHolds = {
    touch: vi.fn(),
    release: vi.fn(),
    setSwitch: vi.fn(),
  }
  const handlers: CommandHandler[] = []
  const browserMode = createBrowserMode({
    config: loadConfig({
      INKCAST_DEVICES_FILE: devicesFile,
      MQTT_BASE_TOPIC: "castkit",
    }),
    publisher: {
      isEnabled: true,
      isConnected: true,
      whenConnected: async () => {},
      whenSettled: async () => {},
      publish: async () => {},
      subscribe: async ({ handler }) => {
        handlers.push(handler)
      },
      close: async () => {},
    },
    getGlobalClockConfig: () => ({
      isTwelveHour: true,
      isNumericDate: false,
    }),
    platform: {
      viewHolds,
      hub: {
        get: () => undefined,
        subscribe: () => () => {},
      },
      runtime: { executeAction: async () => undefined },
    } satisfies BrowserModePlatform,
  })
  await browserMode.start()
  cleanups.push(() => browserMode.stop())
  return {
    browserMode,
    viewHolds,
    receive: async (topic: string, payload: string) => {
      await Promise.all(
        handlers.map((handler) =>
          handler({
            topic: `castkit/${DEVICE_ID}/${topic}`,
            payload,
          }),
        ),
      )
    },
  }
}

test("a command from the house, such as a spoken one, holds the display like a touch", async () => {
  const { receive, viewHolds } = await createFixture()
  await receive(
    "command",
    JSON.stringify({
      action: "view",
      value: "now-playing",
    }),
  )
  expect(viewHolds.touch).toHaveBeenCalledExactlyOnceWith(
    DEVICE_ID,
  )
  await receive(
    "command",
    JSON.stringify({ action: "view_release" }),
  )
  expect(viewHolds.release).toHaveBeenCalledExactlyOnceWith(
    DEVICE_ID,
  )
})

test("a view that only the house can show, or a broken command, holds nothing", async () => {
  const { receive, viewHolds } = await createFixture()
  await receive(
    "command",
    JSON.stringify({ action: "view", value: "house-only" }),
  )
  await receive("command", "not a command")
  // The house chooses views by itself all day; that is no person.
  await receive("view/set", "Now Playing")
  expect(viewHolds.touch).not.toHaveBeenCalled()
})

test("the View hold switch holds the display until it is off", async () => {
  const { receive, viewHolds } = await createFixture()
  await receive("view_hold/set", "on")
  await receive("view_hold/set", "off")
  expect(viewHolds.setSwitch.mock.calls).toEqual([
    [{ deviceId: DEVICE_ID, isOn: true }],
    [{ deviceId: DEVICE_ID, isOn: false }],
  ])
})

test("a touch on the display holds it", async () => {
  const { browserMode, viewHolds } = await createFixture()
  const app = new Hono()
  const { injectWebSocket } = browserMode.attach(app)
  const server = serve({
    fetch: app.fetch,
    hostname: "127.0.0.1",
    port: 0,
  }) as HttpServer
  injectWebSocket(server)
  await new Promise<void>((resolve) => {
    server.once("listening", () => resolve())
  })
  cleanups.push(() => {
    server.closeAllConnections()
    server.close()
  })
  const { port } = server.address() as AddressInfo
  const socket = new WebSocket(
    `ws://127.0.0.1:${port}/d/${DEVICE_ID}/ws`,
  )
  cleanups.push(() => socket.close())
  await new Promise<void>((resolve) => {
    socket.addEventListener("message", () => resolve(), {
      once: true,
    })
  })
  socket.send(
    JSON.stringify({
      type: "command",
      command: { action: "play_pause" },
    }),
  )
  await vi.waitFor(() => {
    expect(viewHolds.touch).toHaveBeenCalledWith(DEVICE_ID)
  })
})
