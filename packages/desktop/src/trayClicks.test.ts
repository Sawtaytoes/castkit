import { EventEmitter } from "node:events"
import { describe, expect, test, vi } from "vitest"
import { connectTrayClicks } from "./trayClicks.ts"

const connectFakeTray = (platform: NodeJS.Platform) => {
  const popUpContextMenu = vi.fn()
  const openSettings = vi.fn()
  const tray = Object.assign(new EventEmitter(), {
    popUpContextMenu,
  })
  connectTrayClicks({ tray, platform, openSettings })
  return { tray, popUpContextMenu, openSettings }
}

describe("connectTrayClicks", () => {
  test.each([
    "win32",
    "linux",
  ] as const)("a single click on %s opens the settings window and no menu", (platform) => {
    const { tray, popUpContextMenu, openSettings } =
      connectFakeTray(platform)
    tray.emit("click")
    expect(openSettings).toHaveBeenCalledTimes(1)
    expect(popUpContextMenu).not.toHaveBeenCalled()
  })

  test("the second press of a double click brings the settings window forward again", () => {
    const { tray, popUpContextMenu, openSettings } =
      connectFakeTray("win32")
    tray.emit("click")
    tray.emit("double-click")
    expect(openSettings).toHaveBeenCalledTimes(2)
    expect(popUpContextMenu).not.toHaveBeenCalled()
  })

  test("a click on macOS opens the menu", () => {
    const { tray, popUpContextMenu, openSettings } =
      connectFakeTray("darwin")
    tray.emit("click")
    expect(popUpContextMenu).toHaveBeenCalledTimes(1)
    expect(openSettings).not.toHaveBeenCalled()
  })
})
