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

/**
 * The bounding box of the probe color in a rendered PNG, or `null` when the
 * render holds none (the view drew no picture).
 *
 * Scans with plain loops over the raw bytes, as `quantize.ts` does: a clock
 * view runs this every minute, and an object per pixel costs a large panel
 * two million allocations each time.
 */
export const findImageProbeRect = async (
  probePng: Buffer,
): Promise<PixelRect | null> => {
  const { data, info } = await sharp(probePng)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width, height, channels } = info
  const minimumRed = PROBE_RED - PROBE_CHANNEL_TOLERANCE
  const maximumGreen = PROBE_GREEN + PROBE_CHANNEL_TOLERANCE
  const minimumBlue = PROBE_BLUE - PROBE_CHANNEL_TOLERANCE
  let left = width
  let top = height
  let right = 0
  let bottom = 0
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      const offset = (row * width + column) * channels
      if (
        (data[offset] ?? 0) >= minimumRed &&
        (data[offset + 1] ?? 0) <= maximumGreen &&
        (data[offset + 2] ?? 0) >= minimumBlue
      ) {
        left = Math.min(left, column)
        top = Math.min(top, row)
        right = Math.max(right, column + 1)
        bottom = Math.max(bottom, row + 1)
      }
    }
  }
  return right > left && bottom > top
    ? {
        left,
        top,
        width: right - left,
        height: bottom - top,
      }
    : null
}
