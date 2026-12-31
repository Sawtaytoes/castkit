/**
 * How a scoreboard divides its own box. A panel has no scrollbar, so the
 * view counts what fits and leaves the rest out, and it never starts a row
 * that the glass would cut.
 */

/** The height of a row in text sizes, with room above and below. */
const ROW_HEIGHT = 1.75
const ROW_GAP = 8
/** Two short lists side by side read better than one that shrinks. */
const MAX_COLUMNS = 3
/** Below this a score cannot be read across a room. */
const MINIMUM_SCALE = 0.75
/** Above this a short name looks like a headline. */
const MAXIMUM_SCALE = 2

export type BoxSize = { width: number; height: number }

/** The size of the scores, from the box and not from the display. */
export const getScoreboardFontSize = ({
  width,
  height,
}: BoxSize) =>
  Math.max(
    14,
    Math.min(
      width / 20,
      Math.max(height / 19, Math.min(20, height / 15)),
    ),
  )

/** A wide box has room for the race and the notices beside the scores. */
export const getIsSideBySide = ({
  width,
  height,
}: BoxSize) => width >= 720 && width / height > 1.4

type RowPlayer = { name: string; label?: string }

/** The widest row in text sizes: a place, the name, a turn, and the value. */
const getRowWidth = (players: RowPlayer[]) =>
  Math.max(
    ...players.map(
      ({ name, label = "" }) =>
        6.5 + name.length * 0.65 + label.length * 0.42,
    ),
  )

/**
 * Columns, the size of a row's text, and the number of players that finish
 * on the panel. Everyone is shown in the largest text that holds them all.
 * Only when that text is too small to read do the last ones become a count.
 */
export const chooseScoreRows = ({
  players,
  fontSize,
  width,
  height,
}: BoxSize & {
  players: RowPlayer[]
  fontSize: number
}) => {
  const count = players.length
  if (count === 0 || width === 0 || height === 0)
    return { columns: 1, scale: 1, visibleCount: 0 }
  const rowWidth = getRowWidth(players)
  const getColumnWidth = (columns: number) =>
    (width - (columns - 1) * ROW_GAP) / columns
  const candidates = Array.from(
    { length: Math.min(MAX_COLUMNS, count) },
    (_, index) => {
      const columns = index + 1
      const rows = Math.ceil(count / columns)
      return {
        columns,
        scale: Math.min(
          MAXIMUM_SCALE,
          getColumnWidth(columns) / (rowWidth * fontSize),
          (height - (rows - 1) * ROW_GAP) /
            rows /
            (ROW_HEIGHT * fontSize),
        ),
      }
    },
  )
  // One column keeps the order plain, so more must read clearly larger.
  const best = candidates.reduce((chosen, candidate) =>
    candidate.scale > chosen.scale * 1.15
      ? candidate
      : chosen,
  )
  if (best.scale >= MINIMUM_SCALE)
    return { ...best, visibleCount: count }
  const rowHeight = MINIMUM_SCALE * ROW_HEIGHT * fontSize
  const rows = Math.floor(
    (height + ROW_GAP) / (rowHeight + ROW_GAP),
  )
  const columns = Math.max(
    1,
    candidates.filter(
      (candidate) =>
        getColumnWidth(candidate.columns) >=
        MINIMUM_SCALE * rowWidth * fontSize,
    ).length,
  )
  return {
    columns,
    scale: MINIMUM_SCALE,
    // The last place says how many are left out.
    visibleCount: Math.max(
      0,
      Math.min(count, rows * columns - 1),
    ),
  }
}

/** A long answer gets smaller words before it loses any. */
export const getNoticeScale = ({
  text,
  isSideBySide,
}: {
  text: string
  isSideBySide: boolean
}) =>
  text.length > 220
    ? isSideBySide
      ? 0.86
      : 0.72
    : text.length > 110
      ? isSideBySide
        ? 1
        : 0.86
      : 1
