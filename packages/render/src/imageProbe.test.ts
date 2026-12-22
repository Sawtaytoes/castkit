import sharp from "sharp"
import { describe, expect, test } from "vitest"
import {
  findImageProbeRect,
  getImageProbeDataUri,
} from "./imageProbe.ts"

const buildFrameWithProbe = async ({
  probeLeft,
  probeTop,
}: {
  probeLeft: number
  probeTop: number
}) => {
  const probeTile = Buffer.from(
    (await getImageProbeDataUri()).split(",")[1] ?? "",
    "base64",
  )
  const probeBlock = await sharp(probeTile)
    .resize(30, 20, { kernel: "nearest" })
    .png()
    .toBuffer()
  return sharp({
    create: {
      width: 100,
      height: 60,
      channels: 3,
      background: { r: 255, g: 255, b: 255 },
    },
  })
    .composite([
      { input: probeBlock, left: probeLeft, top: probeTop },
    ])
    .png()
    .toBuffer()
}

describe("findImageProbeRect", () => {
  test("returns the probe color's bounding box", async () => {
    expect(
      await findImageProbeRect(
        await buildFrameWithProbe({
          probeLeft: 12,
          probeTop: 7,
        }),
      ),
    ).toEqual({ left: 12, top: 7, width: 30, height: 20 })
  })

  test("returns null when the frame holds no probe color", async () => {
    const blankFrame = await sharp({
      create: {
        width: 40,
        height: 20,
        channels: 3,
        background: { r: 85, g: 85, b: 85 },
      },
    })
      .png()
      .toBuffer()

    expect(await findImageProbeRect(blankFrame)).toBe(null)
  })
})
