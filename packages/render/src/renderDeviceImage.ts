import type { DeviceMetadata } from "@castkit/core/devices/device"
import type { PanelMargin } from "@castkit/core/panels/safeArea"
import { resolveSafeArea } from "@castkit/core/panels/safeArea"
import type {
  DitherAdjustments,
  FullColorEncoding,
} from "@castkit/core/pipeline/dither"
import { ditherToPanel } from "@castkit/core/pipeline/dither"
import type { ReactElement } from "react"
import sharp from "sharp"
import type { RenderEngine } from "./engine.ts"
import { findImageProbeRect } from "./imageProbe.ts"

/**
 * The core server primitive: turn a view + a device into the exact panel-ready
 * PNG that device draws. Composes the two Phase-0 halves — render the view
 * supersampled with the given engine, then dither it to the device's palette
 * using that device's registered profile (algorithm, supersample, rotation).
 * Optional `adjustments` (brightness/saturation, 1 = neutral) pass through to
 * the dither pipeline so the server can expose them as Home Assistant knobs.
 *
 * When `margin` is set the view is laid out in the smaller safe box
 * (so its text reflows/sizes to what stays visible) and composited onto a
 * full-size white canvas at the inset offset before dithering.
 *
 * The engine is passed in (not created here) so the caller reuses one browser
 * across many renders instead of paying the launch cost per image.
 *
 * `imageProbeElement` is the same view with its picture swapped for the probe
 * color (`getImageProbeDataUri`). When it is given and the panel dithers with
 * an algorithm other than `threshold`, only the picture's rectangle is
 * dithered and the rest of the frame is quantized with `threshold`, so the
 * text beside an album cover stays crisp. A probe that finds no picture
 * leaves the whole frame on `threshold`, and so does `null`, which says the
 * view has no picture to look for and skips the probe render. Leave it out to
 * dither the whole frame.
 */
export const renderDeviceImage = async ({
  engine,
  element,
  device,
  adjustments,
  margin,
  fullColorEncoding,
  imageProbeElement,
}: {
  engine: RenderEngine
  element: ReactElement
  imageProbeElement?: ReactElement | null
  device: DeviceMetadata
  adjustments?: DitherAdjustments
  margin?: PanelMargin
  fullColorEncoding?: FullColorEncoding
}): Promise<Buffer> => {
  const supersampleFactor =
    device.ditherProfile.supersampleFactor
  const { inset, hasInset, contentWidth, contentHeight } =
    resolveSafeArea({
      width: device.width,
      height: device.height,
      margin,
    })

  const supersampledPng = await engine.render({
    element,
    width: hasInset ? contentWidth : device.width,
    height: hasInset ? contentHeight : device.height,
    supersampleFactor,
  })

  // Place the inset render on a full-size white canvas (both supersampled) so
  // the mat-covered margin is blank, then dither the whole panel uniformly.
  const framedPng = hasInset
    ? await sharp({
        create: {
          width: device.width * supersampleFactor,
          height: device.height * supersampleFactor,
          channels: 4,
          background: { r: 255, g: 255, b: 255, alpha: 1 },
        },
      })
        .composite([
          {
            input: supersampledPng,
            left: inset.left * supersampleFactor,
            top: inset.top * supersampleFactor,
          },
        ])
        .png()
        .toBuffer()
    : supersampledPng

  const algorithm = device.ditherProfile.algorithm
  const isRegionDithered =
    imageProbeElement !== undefined &&
    algorithm !== "off" &&
    algorithm !== "threshold"
  const probeRect =
    isRegionDithered && imageProbeElement !== null
      ? await findImageProbeRect(
          await engine.render({
            element: imageProbeElement,
            width: hasInset ? contentWidth : device.width,
            height: hasInset
              ? contentHeight
              : device.height,
            supersampleFactor: 1,
          }),
        )
      : null
  const ditherRegions = isRegionDithered
    ? probeRect === null
      ? []
      : [
          {
            ...probeRect,
            left: probeRect.left + inset.left,
            top: probeRect.top + inset.top,
          },
        ]
    : undefined

  return ditherToPanel({
    imageBuffer: framedPng,
    width: device.width,
    height: device.height,
    palette: device.palette,
    algorithm: device.ditherProfile.algorithm,
    rotation: device.rotation,
    adjustments,
    ...(fullColorEncoding ? { fullColorEncoding } : {}),
    ...(ditherRegions ? { ditherRegions } : {}),
  })
}
