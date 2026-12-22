import {
  type DeviceMetadata,
  IMPRESSION_DEVICE,
  PHAT_DEVICE,
} from "@castkit/core/devices/device"
import { MONOCHROME_PALETTE } from "@castkit/core/panels/palette"
import { createElement } from "react"
import sharp from "sharp"
import { describe, expect, test, vi } from "vitest"
import type { RenderEngine } from "./engine.ts"
import { getImageProbeDataUri } from "./imageProbe.ts"
import { renderDeviceImage } from "./renderDeviceImage.ts"

/**
 * A stub engine that returns a solid full-color PNG at the supersampled size
 * the contract promises — so this test exercises the render→dither composition
 * without launching Chromium.
 */
const createStubEngine = (): RenderEngine => ({
  name: "chromium",
  render: ({ width, height, supersampleFactor }) =>
    sharp({
      create: {
        width: width * supersampleFactor,
        height: height * supersampleFactor,
        channels: 3,
        background: { r: 120, g: 60, b: 200 },
      },
    })
      .png()
      .toBuffer(),
})

const paletteKeys = (
  palette: readonly (readonly [number, number, number])[],
) =>
  new Set(
    palette.map(
      (color) => `${color[0]},${color[1]},${color[2]}`,
    ),
  )

describe("renderDeviceImage", () => {
  test.each([
    { device: PHAT_DEVICE },
    { device: IMPRESSION_DEVICE },
  ])("produces a native-sized, palette-conformant image for $device.id", async ({
    device,
  }) => {
    const output = await renderDeviceImage({
      engine: createStubEngine(),
      element: createElement("div"),
      device,
    })

    const { data, info } = await sharp(output)
      .raw()
      .toBuffer({ resolveWithObject: true })

    // rotation 0 and 180 both preserve the native dimensions.
    expect(info.width).toBe(device.width)
    expect(info.height).toBe(device.height)

    const allowed = paletteKeys(device.palette)
    const offendingColors = new Set<string>()
    Array.from({
      length: info.width * info.height,
    }).forEach((_unused, pixelIndex) => {
      const byteOffset = pixelIndex * info.channels
      const key = `${data[byteOffset]},${data[byteOffset + 1]},${data[byteOffset + 2]}`
      if (!allowed.has(key)) {
        offendingColors.add(key)
      }
    })

    // Collect, then assert once. One expect() per pixel is 384k calls on the
    // Impression, which took ~6.5 s on CI against a 5 s timeout — and the set
    // of off-palette colors localizes a dither bug better than the first bad
    // pixel's index does.
    expect(Array.from(offendingColors)).toEqual([])
  })
})

describe("renderDeviceImage with an image probe", () => {
  const SMALL_DEVICE: DeviceMetadata = {
    ...PHAT_DEVICE,
    width: 60,
    height: 40,
    palette: MONOCHROME_PALETTE,
    rotation: 0,
    ditherProfile: {
      algorithm: "floyd-steinberg",
      supersampleFactor: 2,
    },
  }
  const MARGIN = { top: 6, right: 2, bottom: 4, left: 10 }
  /** Where the stub view draws its picture, in the view's own box. */
  const PICTURE = { left: 5, top: 3, width: 12, height: 9 }

  /**
   * Draws a flat mid-gray view, or for the probe element the same view with
   * the probe color in the picture's place.
   */
  const createProbedEngine = ({
    hasPicture = true,
  }: {
    hasPicture?: boolean
  } = {}) => {
    const render = vi.fn<RenderEngine["render"]>(
      async ({
        element,
        width,
        height,
        supersampleFactor,
      }) => {
        const probeTile = await sharp(
          Buffer.from(
            (await getImageProbeDataUri()).split(",")[1] ??
              "",
            "base64",
          ),
        )
          .resize(PICTURE.width, PICTURE.height, {
            kernel: "nearest",
          })
          .png()
          .toBuffer()
        return sharp({
          create: {
            width: width * supersampleFactor,
            height: height * supersampleFactor,
            channels: 3,
            background: { r: 100, g: 100, b: 100 },
          },
        })
          .composite(
            element.type === "img" && hasPicture
              ? [
                  {
                    input: probeTile,
                    left: PICTURE.left,
                    top: PICTURE.top,
                  },
                ]
              : [],
          )
          .png()
          .toBuffer()
      },
    )
    return { name: "satori", render } satisfies RenderEngine
  }

  /** The columns and rows holding white, which only a dither puts there. */
  const readWhiteBounds = async (output: Buffer) => {
    const { data, info } = await sharp(output)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    const cells = Array.from(
      { length: info.width * info.height },
      (_, index) => ({
        column: index % info.width,
        row: Math.floor(index / info.width),
        red: data[index * info.channels] ?? 0,
      }),
    ).filter(
      // Leave out the blank margin around the view.
      ({ column, row }) =>
        column >= MARGIN.left &&
        column < info.width - MARGIN.right &&
        row >= MARGIN.top &&
        row < info.height - MARGIN.bottom,
    )
    const whiteCells = cells.filter(
      ({ red }) => red === 255,
    )
    return whiteCells.length === 0
      ? null
      : {
          left: Math.min(
            ...whiteCells.map(({ column }) => column),
          ),
          top: Math.min(
            ...whiteCells.map(({ row }) => row),
          ),
          right: Math.max(
            ...whiteCells.map(({ column }) => column),
          ),
          bottom: Math.max(
            ...whiteCells.map(({ row }) => row),
          ),
        }
  }

  test("dithers only the picture, moved by the margin", async () => {
    const bounds = await readWhiteBounds(
      await renderDeviceImage({
        engine: createProbedEngine(),
        element: createElement("div"),
        imageProbeElement: createElement("img"),
        device: SMALL_DEVICE,
        margin: MARGIN,
      }),
    )
    const left = MARGIN.left + PICTURE.left
    const top = MARGIN.top + PICTURE.top

    expect(bounds).not.toBe(null)
    // White reaches near every edge of the picture and never passes one.
    expect(bounds?.left).toBeGreaterThanOrEqual(left)
    expect(bounds?.left).toBeLessThanOrEqual(left + 2)
    expect(bounds?.top).toBeGreaterThanOrEqual(top)
    expect(bounds?.top).toBeLessThanOrEqual(top + 2)
    expect(bounds?.right).toBeLessThan(left + PICTURE.width)
    expect(bounds?.right).toBeGreaterThanOrEqual(
      left + PICTURE.width - 3,
    )
    expect(bounds?.bottom).toBeLessThan(
      top + PICTURE.height,
    )
    expect(bounds?.bottom).toBeGreaterThanOrEqual(
      top + PICTURE.height - 3,
    )
  })

  test("keeps the whole frame crisp when the probe finds no picture", async () => {
    expect(
      await readWhiteBounds(
        await renderDeviceImage({
          engine: createProbedEngine({ hasPicture: false }),
          element: createElement("div"),
          imageProbeElement: createElement("img"),
          device: SMALL_DEVICE,
          margin: MARGIN,
        }),
      ),
    ).toBe(null)
  })

  test("a null probe keeps the whole frame crisp without a second render", async () => {
    const engine = createProbedEngine()
    const output = await renderDeviceImage({
      engine,
      element: createElement("div"),
      imageProbeElement: null,
      device: SMALL_DEVICE,
      margin: MARGIN,
    })

    expect(await readWhiteBounds(output)).toBe(null)
    expect(engine.render).toHaveBeenCalledTimes(1)
  })

  test("dithers the whole frame when no probe is given", async () => {
    expect(
      await readWhiteBounds(
        await renderDeviceImage({
          engine: createProbedEngine(),
          element: createElement("div"),
          device: SMALL_DEVICE,
          margin: MARGIN,
        }),
      ),
    ).not.toBe(null)
  })

  test.each([
    "off",
    "threshold",
  ] as const)("skips the probe render when the panel's algorithm is %s", async (algorithm) => {
    const engine = createProbedEngine()
    await renderDeviceImage({
      engine,
      element: createElement("div"),
      imageProbeElement: createElement("img"),
      device: {
        ...SMALL_DEVICE,
        ditherProfile: {
          algorithm,
          supersampleFactor: 2,
        },
      },
    })

    expect(engine.render).toHaveBeenCalledTimes(1)
  })
})
