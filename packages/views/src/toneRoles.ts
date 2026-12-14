import { epaperColours } from "@charcuterie/tokens/epaper"
import type { ViewColorMode } from "./viewProps.ts"

/**
 * The tonal role scale: what a view draws in, named by the job the ink does,
 * with the literal chosen per color mode so it lands EXACTLY on a level the
 * panel paints.
 *
 * Exact matters because the quantizer dithers any value between two palette
 * levels, and text should never need dithering. A `grayscale4` panel paints
 * 0, 85, 144 and 255 and nothing else; a 100 would arrive as a stipple of 85
 * and 144. So a view never spells a gray: it names `secondaryText` or `rule`,
 * and the table below picks the level.
 *
 * Gray modes get their levels by snapping fixed targets onto the panel's own
 * gray levels (`buildGrayToneRoles`), which is also how a future mode with a
 * different level count — 8 grays, 256 — gets a correct row without anyone
 * picking values by hand. See
 * docs/decisions/2026-12-14-gray-panels-get-a-tonal-role-scale.md.
 */
export type ToneRoles = {
  /** The page. */
  paper: string
  /** Primary text: an event summary, the temperature. */
  ink: string
  /**
   * The figure a view is built around — a clock face, a headline date. The
   * accent ink on a panel that has one (Spectra 6 blue), ink everywhere else:
   * a gray clock is a weaker clock.
   */
  anchor: string
  /**
   * The repeated label beside a value — an event's time. The accent ink on a
   * panel that has one, the secondary gray on a gray panel, ink on mono.
   */
  label: string
  /** Supporting text: the date under a clock, the weather condition. */
  secondaryText: string
  /** Hairlines and box borders. `null` when the mode has no gray for one. */
  rule: string | null
  /**
   * A light flat fill that dark text can sit on, never reversed text. `null`
   * when the mode has no gray light enough; a view then marks the row with
   * an ink bar instead.
   */
  band: string | null
}

/**
 * Where each gray role wants to sit, on a 0–255 neutral scale. Snapped to the
 * nearest level the panel has:
 *
 * | target | grayscale4 (0/85/144/255) | grayscale (n x 17) | monochrome |
 * | --- | --- | --- | --- |
 * | secondary text 85 | 85 | 85 | 0 (ink) |
 * | rule 153 | 144 | 153 | none |
 * | band 204 | none (snaps to paper) | 204 | none |
 *
 * 85 rather than anything lighter for text: 144 text is too faint to read
 * across a room. 204 for the band because the light gray must separate the
 * row from the paper AND keep black text on it legible — on four levels the
 * only candidate, 144, did neither well enough, which the snap reports by
 * landing on paper.
 */
export const GRAY_ROLE_TARGETS = {
  secondaryText: 85,
  rule: 153,
  band: 204,
} as const

const toGrayHex = (level: number) => {
  const channel = Math.round(level)
    .toString(16)
    .padStart(2, "0")
    .toUpperCase()
  return `#${channel}${channel}${channel}`
}

/** The level in `levels` nearest to `target`; ties go to the darker one. */
export const snapToNearestLevel = ({
  target,
  levels,
}: {
  target: number
  levels: readonly number[]
}) =>
  levels.reduce((nearest, level) => {
    const distance = Math.abs(level - target)
    const nearestDistance = Math.abs(nearest - target)
    return distance < nearestDistance ||
      (distance === nearestDistance && level < nearest)
      ? level
      : nearest
  })

/**
 * The role row for a panel that paints only neutral grays, from its levels.
 * Darkest level is ink, lightest is paper. A role whose target snaps onto ink
 * or paper has no gray of its own on this panel: secondary text falls back to
 * ink, a rule or band to `null`.
 */
export const buildGrayToneRoles = ({
  levels,
}: {
  levels: readonly number[]
}): ToneRoles => {
  const inkLevel = Math.min(...levels)
  const paperLevel = Math.max(...levels)
  const snap = (target: number) =>
    snapToNearestLevel({ target, levels })
  const getIsOwnGray = (level: number) =>
    level !== inkLevel && level !== paperLevel

  const secondaryLevel = snap(
    GRAY_ROLE_TARGETS.secondaryText,
  )
  const ruleLevel = snap(GRAY_ROLE_TARGETS.rule)
  const bandLevel = snap(GRAY_ROLE_TARGETS.band)
  const secondaryText = toGrayHex(
    getIsOwnGray(secondaryLevel)
      ? secondaryLevel
      : inkLevel,
  )

  return {
    paper: toGrayHex(paperLevel),
    ink: toGrayHex(inkLevel),
    anchor: toGrayHex(inkLevel),
    label: secondaryText,
    secondaryText,
    rule: getIsOwnGray(ruleLevel)
      ? toGrayHex(ruleLevel)
      : null,
    band: getIsOwnGray(bandLevel)
      ? toGrayHex(bandLevel)
      : null,
  }
}

/** n x 17 for n = 0..15: the M5Paper's sixteen levels. */
const GRAYSCALE16_LEVELS = Array.from(
  { length: 16 },
  (_, levelIndex) => levelIndex * 17,
)

const spectra6 = epaperColours.spectra6

/**
 * Every view's tones, per color mode. The gray rows are DERIVED from the
 * panel levels in `@castkit/core`'s `PALETTE_BY_COLOR_MODE`; a test in
 * `@castkit/render` (which sees both packages) holds every value here to an
 * exact entry of that mode's palette.
 *
 * Spectra 6 keeps the 2026-09-14 accent rule unchanged: the anchor and the
 * labels take the blue, and it has no gray, so secondary text is ink.
 */
export const TONE_ROLES_BY_COLOR_MODE: Record<
  ViewColorMode,
  ToneRoles
> = {
  monochrome: buildGrayToneRoles({ levels: [0, 255] }),
  grayscale4: buildGrayToneRoles({
    levels: [0, 85, 144, 255],
  }),
  grayscale: buildGrayToneRoles({
    levels: GRAYSCALE16_LEVELS,
  }),
  spectra6: {
    paper: spectra6.surface.base,
    ink: spectra6.content.primary,
    anchor: spectra6.intent.accent.solid,
    label: spectra6.intent.accent.solid,
    secondaryText: spectra6.content.primary,
    rule: null,
    band: null,
  },
}

/** The tone roles for the panel a view is being rendered for. */
export const getToneRoles = ({
  colorMode,
}: {
  colorMode: ViewColorMode
}) => TONE_ROLES_BY_COLOR_MODE[colorMode]
