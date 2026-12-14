import { PALETTE_BY_COLOR_MODE } from "@castkit/core/devices/device"
import {
  buildGrayToneRoles,
  TONE_ROLES_BY_COLOR_MODE,
} from "@castkit/views/toneRoles"
import type { ViewColorMode } from "@castkit/views/viewProps"
import { describe, expect, test } from "vitest"

/**
 * The tone roles live in `@castkit/views` and the palettes in
 * `@castkit/core`, which `views` does not depend on. This package sees both,
 * so the guard that every role lands EXACTLY on a panel level lives here: a
 * value between two levels reaches the glass as a dithered stipple, and text
 * must never need dithering.
 */

const toHex = (channels: readonly number[]) =>
  `#${channels
    .map((channel) =>
      Math.round(channel)
        .toString(16)
        .padStart(2, "0")
        .toUpperCase(),
    )
    .join("")}`

const COLOR_MODES = Object.keys(
  TONE_ROLES_BY_COLOR_MODE,
) as ViewColorMode[]

describe("TONE_ROLES_BY_COLOR_MODE", () => {
  test.each(
    COLOR_MODES,
  )("every %s role is an exact entry of that mode's palette", (colorMode) => {
    const paletteHexes =
      PALETTE_BY_COLOR_MODE[colorMode].map(toHex)
    const roleValues = Object.values(
      TONE_ROLES_BY_COLOR_MODE[colorMode],
    ).filter((value): value is string => value !== null)

    expect(
      roleValues.filter(
        (value) =>
          !paletteHexes.includes(value.toUpperCase()),
      ),
    ).toEqual([])
  })

  test.each([
    "monochrome",
    "grayscale",
    "grayscale4",
  ] as const)("the %s row is what its own palette's gray levels build", (colorMode) => {
    const levels = PALETTE_BY_COLOR_MODE[colorMode].map(
      ([red]) => red,
    )

    expect(buildGrayToneRoles({ levels })).toEqual(
      TONE_ROLES_BY_COLOR_MODE[colorMode],
    )
  })
})
