import type { DeviceMetadata } from "@castkit/core/devices/device"
import { GRAYSCALE4_PALETTE } from "@castkit/core/panels/palette"
import sharp from "sharp"
import { afterAll, beforeAll, expect, test } from "vitest"
import {
  createRenderService,
  type RenderService,
} from "./renderService.ts"

/**
 * Now Playing is text beside at most one album cover. These draw the real view
 * and compare it with the same frame on `threshold`, the mode text-only views
 * use: only the cover may differ.
 */
const buildDevice = (
  algorithm: "floyd-steinberg" | "threshold",
): DeviceMetadata => ({
  id: "test-gray4",
  label: "Test four-gray",
  mac: "02:00:00:00:00:01",
  width: 800,
  height: 480,
  colorMode: "grayscale4",
  palette: GRAYSCALE4_PALETTE,
  rotation: 0,
  ditherProfile: { algorithm, supersampleFactor: 2 },
})

const buildCoverDataUri = async () => {
  // Mid-gray sits between two panel levels, so dithering has to mix them.
  const cover = await sharp({
    create: {
      width: 40,
      height: 40,
      channels: 3,
      background: { r: 200, g: 200, b: 200 },
    },
  })
    .png()
    .toBuffer()
  return `data:image/png;base64,${cover.toString("base64")}`
}

const context: { service?: RenderService } = {}

beforeAll(async () => {
  context.service = await createRenderService({
    engineName: "satori",
  })
})

afterAll(async () => {
  await context.service?.close()
})

/** Where the dithered frame differs from the crisp one. */
const findDitheredBounds = async (
  artworkDataUri?: string,
) => {
  const [dithered, crisp] = await Promise.all(
    (["floyd-steinberg", "threshold"] as const).map(
      async (algorithm) => {
        const frame = await context.service?.renderDevice({
          device: buildDevice(algorithm),
          viewName: "Now Playing (Dashboard)",
          clock: {
            timeZone: "America/Chicago",
            isTwelveHour: true,
            isNumericDate: false,
          },
          nowPlaying: {
            title: "Morning Light",
            artist: "Mira Castellanos",
            album: "Songs for a Slow Sunday",
            isPlaying: true,
            ...(artworkDataUri ? { artworkDataUri } : {}),
          },
          now: new Date("2026-12-22T08:57:00Z"),
        })
        return sharp(frame)
          .removeAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true })
      },
    ),
  )
  const channels = dithered?.info.channels ?? 3
  const cells = Array.from(
    { length: 800 * 480 },
    (_, index) => index,
  )
    .filter(
      (index) =>
        dithered?.data[index * channels] !==
        crisp?.data[index * channels],
    )
    .map((index) => ({
      column: index % 800,
      row: Math.floor(index / 800),
    }))
  return cells.reduce<
    { right: number; bottom: number } | undefined
  >(
    (bounds, { column, row }) => ({
      right: Math.max(bounds?.right ?? 0, column),
      bottom: Math.max(bounds?.bottom ?? 0, row),
    }),
    undefined,
  )
}

test("a track without a cover draws every pixel crisp", async () => {
  expect(await findDitheredBounds()).toBeUndefined()
})

test("only the cover is dithered beside a track that has one", async () => {
  const bounds = await findDitheredBounds(
    await buildCoverDataUri(),
  )

  expect(bounds).toBeDefined()
  // The cover ends at 32 + 276 across and 28 + 276 down.
  expect(bounds?.right).toBeLessThan(308)
  expect(bounds?.right).toBeGreaterThan(300)
  expect(bounds?.bottom).toBeLessThan(304)
  expect(bounds?.bottom).toBeGreaterThan(296)
})
