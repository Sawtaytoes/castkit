/**
 * How Printer Status arranges four or more printers, and how many it draws.
 *
 * Every printer is a TILE when a grid of tiles holds them all: the picture,
 * with every word in a strip under it. A screen too small for that keeps the
 * layouts tiles replaced: a 2×2 grid of stacked cards for four printers where
 * it fits, and otherwise one compact row per printer, which holds more of them.
 * A panel has no scrollbar, so the view draws only the rows that FINISH on the
 * glass and never one the edge cuts in half (see
 * docs/decisions/2026-09-14-an-agenda-view-draws-only-the-rows-that-finish-on-the-panel.md).
 *
 * The printers it cannot draw are not dropped silently: a slim strip under the
 * last row says how many more there are and names them. The strip takes the
 * space of its own height, not of a whole row, so a 1280×720 panel still draws
 * nine rows above it.
 *
 * These numbers are the CSS's. `styles.css` sizes a row, the gap between rows
 * and the strip with the same values; a test measures both together.
 */

/** The shortest a row may be: a 48 px button plus the row's own padding. */
export const PRINTER_ROW_MIN_HEIGHT = 64

/**
 * The widest view whose rows are TINY: too narrow for a band beside Pause
 * and Stop, so the name, the state, the job and the band stack in four lines
 * beside the buttons, and a row needs this much more height.
 */
export const PRINTER_ROW_TINY_MAX_WIDTH = 300

/** The shortest a tiny row may be: four lines and the row's padding. */
export const PRINTER_ROW_TINY_MIN_HEIGHT = 84

/** The shortest row a view of this width may draw. */
export const getPrinterRowMinHeight = (
  availableWidth: number,
) =>
  availableWidth <= PRINTER_ROW_TINY_MAX_WIDTH
    ? PRINTER_ROW_TINY_MIN_HEIGHT
    : PRINTER_ROW_MIN_HEIGHT

/**
 * The narrowest view that draws a row at all. Below it a row cannot hold the
 * state word beside Pause and Stop ("Preparing" is cut from 172 px), so the
 * view draws no rows: the strip counts every printer, and a tap lists each
 * one with its state, job and fault. That is a stated limit
 * (docs/panel-limits.md), not a layout squeezed until it fits.
 */
export const PRINTER_ROW_MIN_WIDTH = 188

/** The space between two rows, and between the last row and the strip. */
export const PRINTER_ROW_GAP = 6

/** The height of the "+N more" strip under the last row. */
export const PRINTER_OVERFLOW_HEIGHT = 36

/*
 * Heights are the card area's. Widths are the view's content box: its width
 * less its own padding, the box the CSS container queries measure. Neither
 * moves with the arrangement, so the arrangement cannot undo itself.
 */

/** The space between two tiles. */
export const PRINTER_TILE_GAP = 8

/**
 * The narrowest tile. Its strip is one line: the name over the job, the band,
 * then Pause and Stop. Three of these fit the 1280×720 workbench panel, even
 * while its view is held.
 */
export const PRINTER_TILE_MIN_WIDTH = 380

/**
 * A tile's height without its picture: the padding and border, the line of
 * facts, the strip, and the gaps between them.
 */
const PRINTER_TILE_TEXT_HEIGHT = 108

/**
 * The shortest picture a tile may draw, as in a stacked quad card. A fault's
 * second line takes a little of it on its own tile.
 */
const PRINTER_TILE_PLATE_MIN_HEIGHT = 96

/** The shortest tile. */
export const PRINTER_TILE_MIN_HEIGHT =
  PRINTER_TILE_TEXT_HEIGHT + PRINTER_TILE_PLATE_MIN_HEIGHT

/** A tile's padding and border, left and right. */
const PRINTER_TILE_SIDES = 18

/**
 * How much larger a picture another column must give before the grid takes
 * it. Without this, four printers on a 1080p screen become four tall columns
 * for a picture nobody would see is larger.
 */
const PRINTER_TILE_COLUMN_GAIN = 1.15

/**
 * The grid of tiles that holds EVERY printer with the largest pictures, or
 * null when no grid does. Tiles never hide a printer: a screen that cannot
 * show them all shows rows, which hold more.
 */
export const choosePrinterTileGrid = ({
  availableHeight,
  availableWidth,
  printerCount,
}: {
  availableHeight: number
  availableWidth: number
  printerCount: number
}): { columnCount: number; rowCount: number } | null => {
  const grids = Array.from(
    { length: Math.max(0, printerCount - 1) },
    (_, index) => {
      const columnCount = index + 2
      const rowCount = Math.ceil(printerCount / columnCount)
      const width =
        (availableWidth -
          PRINTER_TILE_GAP * (columnCount - 1)) /
        columnCount
      const height =
        (availableHeight -
          PRINTER_TILE_GAP * (rowCount - 1)) /
        rowCount
      return {
        columnCount,
        rowCount,
        isFitting:
          width >= PRINTER_TILE_MIN_WIDTH &&
          height >= PRINTER_TILE_MIN_HEIGHT,
        // A plate picture is square, so its shorter side is its size.
        plateSize: Math.min(
          width - PRINTER_TILE_SIDES,
          height - PRINTER_TILE_TEXT_HEIGHT,
        ),
      }
    },
  ).filter(({ isFitting }) => isFitting)
  const [firstGrid, ...widerGrids] = grids
  if (!firstGrid) {
    return null
  }
  const { columnCount, rowCount } = widerGrids.reduce(
    (best, grid) =>
      grid.plateSize >
      best.plateSize * PRINTER_TILE_COLUMN_GAIN
        ? grid
        : best,
    firstGrid,
  )
  return { columnCount, rowCount }
}

/**
 * The height of two quad cards' facts and buttons, one above the other: 276 px
 * and 26 px of padding and border, twice, plus the 12 px gap.
 */
const PRINTER_QUAD_FACTS_HEIGHT = 624

/** The shortest picture a stacked quad card may draw above its facts. */
export const PRINTER_QUAD_STACKED_PLATE_MIN_HEIGHT = 96

/** The gap between a stacked card's picture and its facts. */
const PRINTER_QUAD_CARD_GAP = 10

/** The shortest card area that holds two stacked quad cards. */
export const PRINTER_QUAD_STACKED_MIN_HEIGHT =
  PRINTER_QUAD_FACTS_HEIGHT +
  2 *
    (PRINTER_QUAD_STACKED_PLATE_MIN_HEIGHT +
      PRINTER_QUAD_CARD_GAP)

/**
 * The narrowest view that holds two quad cards side by side: two 294 px
 * cards and the gap. Below it, each card is too narrow for the name beside
 * the state chip and for the buttons' words, so a phone gets rows.
 */
export const PRINTER_QUAD_MIN_WIDTH = 600

export type PrinterLayout =
  | "columns"
  | "tiles"
  | "quad"
  | "list"

/** One, two and three printers keep their columns; four and up are new. */
export const choosePrinterLayout = ({
  availableHeight,
  availableWidth,
  printerCount,
}: {
  availableHeight: number
  availableWidth: number
  printerCount: number
}): PrinterLayout => {
  if (printerCount < 4) {
    return "columns"
  }
  if (
    choosePrinterTileGrid({
      availableHeight,
      availableWidth,
      printerCount,
    })
  ) {
    return "tiles"
  }
  return printerCount === 4 &&
    availableWidth >= PRINTER_QUAD_MIN_WIDTH &&
    availableHeight >= PRINTER_QUAD_STACKED_MIN_HEIGHT
    ? "quad"
    : "list"
}

const countRowsThatFit = ({
  availableHeight,
  rowMinHeight,
}: {
  availableHeight: number
  rowMinHeight: number
}) =>
  Math.max(
    0,
    Math.floor(
      (availableHeight + PRINTER_ROW_GAP) /
        (rowMinHeight + PRINTER_ROW_GAP),
    ),
  )

/**
 * How many printer rows to draw, and how many the strip reports as hidden.
 *
 * Every printer is drawn when every row fits. When one does not, the strip
 * takes its place at the foot, and the rows are counted again in the height
 * the strip leaves.
 */
export const fitPrinterRows = ({
  availableHeight,
  availableWidth,
  printerCount,
}: {
  availableHeight: number
  availableWidth: number
  printerCount: number
}) => {
  if (availableWidth < PRINTER_ROW_MIN_WIDTH) {
    return { visibleCount: 0, hiddenCount: printerCount }
  }
  const rowMinHeight =
    getPrinterRowMinHeight(availableWidth)
  if (
    printerCount <=
    countRowsThatFit({ availableHeight, rowMinHeight })
  ) {
    return { visibleCount: printerCount, hiddenCount: 0 }
  }
  const visibleCount = Math.min(
    printerCount,
    countRowsThatFit({
      availableHeight:
        availableHeight -
        PRINTER_OVERFLOW_HEIGHT -
        PRINTER_ROW_GAP,
      rowMinHeight,
    }),
  )
  return {
    visibleCount,
    hiddenCount: printerCount - visibleCount,
  }
}
