import { describe, expect, test } from "vitest"
import type { DisplaySnapshot } from "./displayMatching.ts"
import { placeSettingsWindow } from "./settingsWindowPlacement.ts"

const createDisplay = (
  id: number,
  bounds: DisplaySnapshot["bounds"],
): DisplaySnapshot => ({
  id,
  label: `Monitor ${id}`,
  bounds,
  // A taskbar along the bottom.
  workArea: { ...bounds, height: bounds.height - 48 },
})

const main = createDisplay(1, {
  x: 0,
  y: 0,
  width: 2560,
  height: 1440,
})
const small = createDisplay(2, {
  x: 2560,
  y: 0,
  width: 1024,
  height: 600,
})
const displays = [main, small]

describe(placeSettingsWindow.name, () => {
  test("the first opening is centered, and large enough to show everything", () => {
    expect(
      placeSettingsWindow({
        placement: null,
        displays,
        currentDisplay: main,
      }),
    ).toEqual({ x: 520, y: 96, width: 1520, height: 1200 })
  })

  test("the first opening fits a small display", () => {
    const placed = placeSettingsWindow({
      placement: null,
      displays,
      currentDisplay: small,
    })
    expect(placed.width).toBeLessThan(1024)
    expect(placed.height).toBeLessThan(552)
    expect(placed.x).toBeGreaterThan(2560)
  })

  test("it opens again exactly where it was left", () => {
    const bounds = {
      x: 200,
      y: 100,
      width: 1513,
      height: 1200,
    }
    expect(
      placeSettingsWindow({
        placement: { bounds, isMaximized: false },
        displays,
        currentDisplay: small,
      }),
    ).toEqual(bounds)
  })

  test("a window partly off its display is moved inside it", () => {
    expect(
      placeSettingsWindow({
        placement: {
          bounds: {
            x: 1800,
            y: 900,
            width: 900,
            height: 700,
          },
          isMaximized: false,
        },
        displays: [main],
        currentDisplay: main,
      }),
    ).toEqual({ x: 1660, y: 692, width: 900, height: 700 })
  })

  test("a damaged size or place still opens whole and inside its display", () => {
    expect(
      placeSettingsWindow({
        placement: {
          bounds: {
            x: 2390.5,
            y: 1300,
            width: 200,
            height: 100,
          },
          isMaximized: false,
        },
        displays,
        currentDisplay: main,
      }),
    ).toEqual({ x: 2080, y: 972, width: 480, height: 420 })
  })

  test("a display smaller than the smallest size is not overflowed", () => {
    const phone = createDisplay(3, {
      x: 0,
      y: 0,
      width: 384,
      height: 400,
    })
    ;[
      null,
      { bounds: main.bounds, isMaximized: false },
    ].forEach((placement) => {
      const { x, y, width, height } = placeSettingsWindow({
        placement,
        displays: [phone],
        currentDisplay: phone,
      })
      expect(x).toBeGreaterThanOrEqual(0)
      expect(y).toBeGreaterThanOrEqual(0)
      expect(x + width).toBeLessThanOrEqual(384)
      expect(y + height).toBeLessThanOrEqual(352)
    })
  })

  test("when its display is gone, it keeps its size on the display in use", () => {
    expect(
      placeSettingsWindow({
        placement: {
          bounds: {
            x: 9000,
            y: 0,
            width: 900,
            height: 700,
          },
          isMaximized: false,
        },
        displays,
        currentDisplay: main,
      }),
    ).toEqual({ x: 830, y: 346, width: 900, height: 700 })
  })
})
