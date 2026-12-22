import type { PixelRect } from "@castkit/core/pipeline/quantize"
import sharp from "sharp"

/**
 * Where a view's pictures land, found by drawing the view once more with
 * every picture swapped for a flat probe color. A view lays its picture out
 * from its own props, so asking the layout is the only answer that cannot
 * drift from it; a rectangle copied into the server would be wrong the first
 * time a padding moves.
 *
 * Magenta is the probe because no view draws it: views paint in palette
 * tones, and the probe copy carries no other picture.
 */
const PROBE_RED = 255
const PROBE_GREEN = 0
const PROBE_BLUE = 255
const PROBE_CHANNEL_TOLERANCE = 48
const PROBE_TILE_SIDE = 8

const probePngPromise = sharp({
  create: {
    width: PROBE_TILE_SIDE,
    height: PROBE_TILE_SIDE,
    channels: 3,
    background: {
      r: PROBE_RED,
      g: PROBE_GREEN,
      b: PROBE_BLUE,
    },
  },
})
  .png()
  .toBuffer()

/** A flat probe-color picture to stand in for a view's artwork or photo. */
export const getImageProbeDataUri = async () =>
  `data:image/png;base64,${(await probePngPromise).toString("base64")}`

const getIsProbePixel = ({
  red,
  green,
  blue,
}: {
  red: number
  green: number
  blue: number
}) =>
  red >= PROBE_RED - PROBE_CHANNEL_TOLERANCE &&
  green <= PROBE_GREEN + PROBE_CHANNEL_TOLERANCE &&
  blue >= PROBE_BLUE - PROBE_CHANNEL_TOLERANCE

/**
 * The bounding box of the probe color in a rendered PNG, or `null` when the
 * render holds none (the view drew no picture).
 */
export const findImageProbeRect = async (
  probePng: Buffer,
): Promise<PixelRect | null> => {
  const { data, info } = await sharp(probePng)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width, height, channels } = info
  const bounds = Array.from(
    { length: width * height },
    (_, pixelIndex) => pixelIndex,
  ).reduce(
    (accumulated, pixelIndex) => {
      const offset = pixelIndex * channels
      if (
        !getIsProbePixel({
          red: data[offset] ?? 0,
          green: data[offset + 1] ?? 0,
          blue: data[offset + 2] ?? 0,
        })
      ) {
        return accumulated
      }
      const column = pixelIndex % width
      const row = Math.floor(pixelIndex / width)
      return {
        left: Math.min(accumulated.left, column),
        top: Math.min(accumulated.top, row),
        right: Math.max(accumulated.right, column + 1),
        bottom: Math.max(accumulated.bottom, row + 1),
      }
    },
    {
      left: width,
      top: height,
      right: 0,
      bottom: 0,
    },
  )
  return bounds.right > bounds.left &&
    bounds.bottom > bounds.top
    ? {
        left: bounds.left,
        top: bounds.top,
        width: bounds.right - bounds.left,
        height: bounds.bottom - bounds.top,
      }
    : null
}
