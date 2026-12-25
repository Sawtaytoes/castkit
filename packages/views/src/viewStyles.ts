import type { IntentName } from "@charcuterie/tokens"
import type { EpaperPalette } from "@charcuterie/tokens/epaper"
import { epaperColours } from "@charcuterie/tokens/epaper"
import type { CSSProperties } from "react"
import type { ViewColorMode } from "./viewProps.ts"

/**
 * Style bits shared by every Inkcast view, so panel-wide constants (font,
 * background, Satori-safe flex column root) live in one place instead of being
 * copied into each component.
 *
 * Every color here comes from `@charcuterie/tokens/epaper`, which resolves to
 * literals precisely because Satori renders to PNG and cannot evaluate a
 * `var()`. Before M5b the views spelled their own inks — `#ffffff`, `#000000`,
 * `#1f4fd0` in four files, `rgb(255, 0, 0)` in a fifth — and none of those five
 * is a color this repo's own quantizer maps 1:1, so none of them was the
 * color that reached the panel.
 */

/**
 * The panel typeface, deliberately NOT one of charcuterie's three. Atkinson
 * Hyperlegible was picked for this hardware — a face designed for low-acuity
 * reading, at a distance, after a 1-bit dither eats the fine detail — and
 * `fitText` below is calibrated to its average glyph advance. Charcuterie ships
 * tokens here, not a typeface decision.
 */
export const PANEL_FONT_FAMILY =
  '"Atkinson Hyperlegible", "Noto Emoji", "DejaVu Sans", "Noto Sans JP", sans-serif'

/**
 * castkit's color mode, in charcuterie's name for the same thing. `spectra6` is the
 * Spectra 6 Impression; `monochrome` is the 1-bit pHAT, and the two disagree about
 * white — an E Ink Spectra 6 panel's paper is `#D0D2D2`, the pHAT's is `#FFFFFF`.
 */
const EPAPER_PALETTE_BY_COLOR_MODE: Record<
  ViewColorMode,
  EpaperPalette
> = {
  spectra6: "spectra6",
  // `mono` and `epaperColours` are @charcuterie/tokens' own spelling of these
  // two names. Left as the library exports them; only our side is renamed.
  monochrome: "mono",
  // A gray panel has no hue, so no intent may carry one and every intent stays
  // ink. Its grays reach a view through `getToneRoles` in `toneRoles.ts`,
  // which picks values that land exactly on the panel's levels.
  grayscale: "mono",
  grayscale4: "mono",
}

/** Every ink available to a view, for the panel it is being rendered for. */
export const getPanelColors = ({
  colorMode,
}: {
  colorMode: ViewColorMode
}) => epaperColours[EPAPER_PALETTE_BY_COLOR_MODE[colorMode]]

/** The Satori-safe base every view's root element starts from. */
export const buildPanelRootStyle = ({
  width,
  height,
  colorMode,
}: {
  width: number
  height: number
  colorMode: ViewColorMode
}): CSSProperties => {
  const colors = getPanelColors({ colorMode })

  return {
    width,
    height,
    display: "flex",
    flexDirection: "column",
    backgroundColor: colors.surface.base,
    color: colors.content.primary,
    fontFamily: PANEL_FONT_FAMILY,
    boxSizing: "border-box",
  }
}

/**
 * A view's accent ink, named by intent rather than by hex.
 *
 * **On a six-ink panel the intent scale *is* the ink set** — accent is the
 * blue, danger the red, warning the yellow, success the green — so a view
 * choosing a color is choosing an intent whether it says so or not. Saying so
 * is what makes the mono collapse free: `monochrome` maps every intent to black, so
 * the `colorMode === "spectra6" ? … : "#000000"` ternary this replaced is now a
 * property of the profile rather than a line each view could forget.
 */
export const getAccentColor = ({
  colorMode,
  intent,
}: {
  colorMode: ViewColorMode
  intent: IntentName
}) => getPanelColors({ colorMode }).intent[intent].solid

/**
 * Average glyph advance of Atkinson Hyperlegible, as a fraction of the font
 * size. Multiplying `fontSize × ratio × characterCount` estimates a line's
 * rendered width without measuring text (neither render engine exposes
 * metrics to the view).
 */
export const AVERAGE_GLYPH_ADVANCE_RATIO = 0.52

/**
 * The most a line may be condensed, as a fraction of the font size subtracted
 * from each glyph's advance (i.e. the tightest negative `letterSpacing`, in
 * em). Squishing buys horizontal room *without* shrinking the glyphs, so it is
 * tried before the font shrinks — but only this far: past it the letters start
 * touching and legibility collapses, which is the "maximum" the maintainer
 * asked for on the squish lever.
 */
const MAXIMUM_CONDENSE_EM = 0.06

/** The widest type may grow against a panel's width, as a height. */
const TYPE_HEIGHT_PER_WIDTH = 0.7

/**
 * The height that sizes a view's type. Views scale their fonts from the panel
 * height, which overruns a panel that is tall for its width; there the width
 * decides instead. A panel wider than about 10:7 gets its own height back.
 */
export const resolveTypeHeight = ({
  width,
  height,
}: {
  width: number
  height: number
}) =>
  Math.min(
    height,
    Math.round(width * TYPE_HEIGHT_PER_WIDTH),
  )

/**
 * Absolute floor (px) a fitted line may shrink to before the view should wrap
 * or ellipsis-truncate instead of shrinking further. Below these the text
 * stops being readable across a room / after 1-bit dithering, which is the
 * bug this guards against (a long title shrank until it was illegible). Split
 * by panel because the mono pHAT dithers fine detail away sooner than the E Ink Spectra 6.
 */
export const READABLE_FONT_FLOOR_PX = {
  monochrome: 15,
  // Anti-aliased edges survive a 16-level quantize, but the same floor as
  // mono until a step wedge on the glass says otherwise.
  grayscale: 15,
  // Fewer levels than `grayscale`, so no reason to go below the mono floor.
  grayscale4: 15,
  spectra6: 24,
} as const

/** Round a letter-spacing to a tenth of a pixel — granular but tidy. */
const roundLetterSpacing = (value: number) =>
  Math.round(value * 10) / 10

/**
 * Shrink-and-condense-to-fit sizing for one line of text, with explicit
 * minimums and maximums on every lever. Estimates the rendered width as
 * `fontSize × 0.52 × text.length` (the Atkinson Hyperlegible average advance)
 * and fits it to `availableWidth × lineCount` in three ordered stages, each
 * preserving legibility as long as it can:
 *
 * 1. **Fits at full size** → base font, normal spacing.
 * 2. **Slightly too wide** → keep the full font size and *condense* the
 *    letter-spacing just enough to fit, up to `MAXIMUM_CONDENSE_EM`. Big
 *    glyphs, tighter tracking — far more legible than a smaller font.
 * 3. **Too wide even fully condensed** → shrink the font (holding max
 *    condense), but never below `minimumFontSize`. At the floor the line stops
 *    shrinking; the caller must wrap (raise `lineCount`) or keep an ellipsis
 *    truncation style so the overflow is clipped, not rendered unreadably
 *    small.
 *
 * Returns both the `fontSize` and the `letterSpacing` (0 or negative) the
 * caller should apply to the line.
 */
export const fitText = ({
  baseFontSize,
  minimumFontSize,
  availableWidth,
  text,
  lineCount = 1,
}: {
  baseFontSize: number
  /** Readable floor (px); pass `READABLE_FONT_FLOOR_PX[colorMode]`. */
  minimumFontSize: number
  availableWidth: number
  text: string
  /** Lines the text may wrap across (width budget = width × lines). */
  lineCount?: number
}) => {
  const characterCount = text.length
  if (characterCount === 0) {
    return { fontSize: baseFontSize, letterSpacing: 0 }
  }

  const widthBudget = availableWidth * lineCount
  const requiredAdvanceRatio =
    widthBudget / (baseFontSize * characterCount)

  // 1. Fits at full size with normal spacing.
  if (requiredAdvanceRatio >= AVERAGE_GLYPH_ADVANCE_RATIO) {
    return { fontSize: baseFontSize, letterSpacing: 0 }
  }

  const tightestAdvanceRatio =
    AVERAGE_GLYPH_ADVANCE_RATIO - MAXIMUM_CONDENSE_EM

  // 2. Fits at full size by condensing letter-spacing (glyphs stay big).
  if (requiredAdvanceRatio >= tightestAdvanceRatio) {
    const condenseEm =
      AVERAGE_GLYPH_ADVANCE_RATIO - requiredAdvanceRatio
    return {
      fontSize: baseFontSize,
      letterSpacing: roundLetterSpacing(
        -condenseEm * baseFontSize,
      ),
    }
  }

  // 3. Too wide even fully condensed → shrink at max condense, but never
  //    below the readable floor. The caller's wrap/ellipsis handles the rest.
  const fittedFontSize =
    widthBudget / (tightestAdvanceRatio * characterCount)
  const clampedFontSize = Math.max(
    Math.round(fittedFontSize),
    minimumFontSize,
  )
  return {
    fontSize: clampedFontSize,
    letterSpacing: roundLetterSpacing(
      -MAXIMUM_CONDENSE_EM * clampedFontSize,
    ),
  }
}

/**
 * How many equal-height rows finish inside `availableHeight`.
 *
 * A panel has no scrollbar and an ePaper panel has no second chance: a row the
 * layout starts but cannot finish is simply cut in half by the glass edge, and
 * on a centered column it pushes the anchor off the *top* edge as well. So a
 * view asks this how many rows it may draw and renders only those — the rows
 * it drops are the least imminent ones, which arrive on a later repaint as the
 * earlier ones fall off the front of the list.
 *
 * `rowHeight` is the full cost of one row: its own leading gap plus its ink
 * height (`fontSize × lineHeight`, rounded up — a fractional line box still
 * occupies a whole pixel row).
 */
export const countRowsThatFit = ({
  availableHeight,
  rowHeight,
}: {
  availableHeight: number
  /** Leading gap + ink height of one row, in px. */
  rowHeight: number
}) => {
  if (rowHeight <= 0) {
    return 0
  }
  return Math.max(
    0,
    Math.floor(availableHeight / rowHeight),
  )
}

/** Below this width a stacked portrait layout has no room for its type. */
const PORTRAIT_MIN_WIDTH = 400

/** A panel must be this much taller than it is wide to stack its parts. */
const PORTRAIT_MIN_ASPECT = 1.25

/**
 * Whether a view should stack its parts at full width instead of setting them
 * side by side. A nearly square panel keeps the side-by-side layout, because
 * it has no spare height to stack into.
 */
export const getIsPortraitPanel = ({
  width,
  height,
}: {
  width: number
  height: number
}) =>
  width >= PORTRAIT_MIN_WIDTH &&
  height >= width * PORTRAIT_MIN_ASPECT

/**
 * The length a portrait layout sizes its type and gaps from: the width, until
 * the panel is too short for a stack that size.
 */
export const resolvePortraitUnit = ({
  width,
  height,
}: {
  width: number
  height: number
}) => Math.min(width, Math.round(height * 0.6))

/** Bold text that wraps to `lineCount` lines, then ends with an ellipsis. */
export const buildWrappingLineStyle = ({
  fontSize,
  letterSpacing,
  lineHeight,
  lineCount,
}: {
  fontSize: number
  letterSpacing: number
  lineHeight: number
  lineCount: number
}): CSSProperties => ({
  // Satori and the browser both end a clamped line with an ellipsis only in
  // the -webkit-box form, so a cut name never reads as a shorter real one.
  display: "-webkit-box",
  WebkitBoxOrient: "vertical",
  WebkitLineClamp: lineCount,
  maxWidth: "100%",
  overflow: "hidden",
  // A word longer than a line breaks instead of running off the panel.
  overflowWrap: "break-word",
  fontSize,
  letterSpacing,
  fontWeight: 700,
  lineHeight,
})

/**
 * Atkinson Hyperlegible Bold's glyph advances, in em, grouped by width and
 * rounded up from the font file. The first pattern that matches a glyph wins.
 * One average cannot serve both "ill" and "MOM": it cut off names in capitals.
 */
const BOLD_GLYPH_ADVANCES = [
  {
    pattern: /[',.:;|!`l ij[\]\u00A0\u00B7]/u,
    advance: 0.33,
  },
  { pattern: /[()\-\u00ADfrt{}]/u, advance: 0.38 },
  { pattern: /["*_/\\1I\u00B0]/u, advance: 0.46 },
  { pattern: /[acsvxyz~7FJLehknou<>]/u, advance: 0.57 },
  {
    pattern: /[bdgpq02345689?$+=^BEPRSTZ]/u,
    advance: 0.65,
  },
  { pattern: /[&ACDGHKNUVXYw]/u, advance: 0.72 },
  { pattern: /[@#OQ]/u, advance: 0.78 },
  { pattern: /[MWm]/u, advance: 0.89 },
  {
    pattern: /[\u2010-\u2013\u2018-\u201F]/u,
    advance: 0.57,
  },
  { pattern: /[ÆæŒœ]/u, advance: 1.06 },
  // Joiners, variation selectors, and accents take no width of their own.
  { pattern: /[\p{Mn}\p{Cf}]/u, advance: 0 },
  // Noto Emoji's single width.
  { pattern: /\p{Extended_Pictographic}/u, advance: 1.28 },
  { pattern: /\p{Ll}/u, advance: 0.65 },
  { pattern: /\p{Lu}/u, advance: 0.8 },
] as const

/** A glyph in no group, such as "%", a symbol, or a Japanese character. */
const FULL_GLYPH_ADVANCE_EM = 1

/** The width of one line of bold text, in em, never narrower than it draws. */
export const estimateBoldTextWidthEm = (text: string) =>
  Array.from(text).reduce(
    (total, glyph) =>
      total +
      (BOLD_GLYPH_ADVANCES.find(({ pattern }) =>
        pattern.test(glyph),
      )?.advance ?? FULL_GLYPH_ADVANCE_EM),
    0,
  )

/** CJK, kana, and full-width forms: a line may break before each one. */
const WIDE_GLYPHS =
  "\\u2E80-\\u9FFF\\uAC00-\\uD7AF\\uF900-\\uFAFF\\uFF00-\\uFF60"

/** Marks that stay with the glyph after them, and with the glyph before. */
const WIDE_OPENING_MARKS = "「『（【〈《〔［"
const WIDE_CLOSING_MARKS =
  "、。，．・：；！？」』）】〉》〕］ー々ぁぃぅぇぉっゃゅょァィゥェォッャュョ"

/**
 * Pieces a line may break between, each with the space before it: words, and
 * each wide glyph. Either keeps the Japanese marks that cannot leave it.
 */
const BREAKABLE_PIECE_PATTERN = new RegExp(
  `\\s*[${WIDE_OPENING_MARKS}]*(?:[${WIDE_GLYPHS}]|[^\\s${WIDE_GLYPHS}]+)[${WIDE_CLOSING_MARKS}]*`,
  "gu",
)

const splitBreakablePieces = (
  text: string,
): readonly string[] =>
  text.match(BREAKABLE_PIECE_PATTERN) ?? []

/**
 * How many lines bold text wraps to, up to `maximumLineCount`, so a layout can
 * reserve that height before it draws. The estimate runs wide: a line too many
 * leaves a little space, and a line too few would cut off words.
 */
export const estimateLineCount = ({
  text,
  fontSize,
  availableWidth,
  maximumLineCount,
}: {
  text: string
  fontSize: number
  availableWidth: number
  maximumLineCount: number
}) => {
  const lineCapacityEm =
    Math.max(1, availableWidth) / Math.max(1, fontSize)
  const { lineCount } = splitBreakablePieces(text).reduce(
    (state, piece) => {
      const word = piece.trimStart()
      const pieceWidth = estimateBoldTextWidthEm(word)
      const gapWidth =
        state.usedWidth === 0 || word === piece
          ? 0
          : estimateBoldTextWidthEm(" ")
      const widthOnLine =
        state.usedWidth + gapWidth + pieceWidth
      if (widthOnLine <= lineCapacityEm) {
        return {
          lineCount: state.lineCount,
          usedWidth: widthOnLine,
        }
      }
      // The piece starts a new line, and a word wider than a line breaks
      // across as many as it needs. Each of those can end a glyph early.
      const brokenLineCapacityEm = Math.max(
        0.5,
        lineCapacityEm -
          Math.max(
            ...Array.from(word).map(
              estimateBoldTextWidthEm,
            ),
          ),
      )
      const linesForPiece =
        pieceWidth <= lineCapacityEm
          ? 1
          : Math.ceil(pieceWidth / brokenLineCapacityEm)
      return {
        lineCount:
          state.lineCount +
          linesForPiece -
          (state.usedWidth === 0 ? 1 : 0),
        usedWidth:
          linesForPiece === 1 ? pieceWidth : lineCapacityEm,
      }
    },
    { lineCount: 1, usedWidth: 0 },
  )
  return Math.min(maximumLineCount, lineCount)
}

/**
 * The largest whole font size, from `baseFontSize` down to the readable floor,
 * at which bold text fits in `maximumLineCount` lines, and the lines it takes.
 * It shrinks before it breaks a word in two. Text too long even at the floor
 * keeps the floor and ends with an ellipsis.
 */
export const fitWrappedText = ({
  baseFontSize,
  minimumFontSize,
  availableWidth,
  text,
  maximumLineCount,
}: {
  baseFontSize: number
  minimumFontSize: number
  availableWidth: number
  text: string
  maximumLineCount: number
}) => {
  const smallestFontSize = Math.min(
    baseFontSize,
    minimumFontSize,
  )
  const countLines = (fontSize: number) =>
    estimateLineCount({
      text,
      fontSize,
      availableWidth,
      maximumLineCount: maximumLineCount + 1,
    })
  const longestWordEm = Math.max(
    0,
    ...splitBreakablePieces(text).map((piece) =>
      estimateBoldTextWidthEm(piece.trimStart()),
    ),
  )
  const fittingFontSizes = Array.from(
    { length: baseFontSize - smallestFontSize + 1 },
    (_, step) => baseFontSize - step,
  ).filter(
    (candidate) =>
      countLines(candidate) <= maximumLineCount,
  )
  const fontSize =
    fittingFontSizes.find(
      (candidate) =>
        longestWordEm * candidate <= availableWidth,
    ) ??
    fittingFontSizes.at(0) ??
    smallestFontSize
  return {
    fontSize,
    lineCount: Math.min(
      maximumLineCount,
      countLines(fontSize),
    ),
  }
}
