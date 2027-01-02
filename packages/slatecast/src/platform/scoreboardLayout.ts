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

type RowPlayer = {
  name: string
  place?: number | null
  label?: string
  value?: number | string
}

/** The tallest row in text sizes. Above this it is only an empty box. */
export const MAXIMUM_ROW_HEIGHT = 8
/** A number this much larger than the name is worth a line of its own. */
const MINIMUM_LARGE_VALUE = 1.8
const MAXIMUM_LARGE_VALUE = 4.5

/** The widest row in text sizes: a place, the name, a turn, and the value. */
const getRowWidth = (players: RowPlayer[]) =>
  Math.max(
    ...players.map(
      ({ name, label = "", place }) =>
        (place ? 8 : 6.5) +
        name.length * 0.65 +
        label.length * 0.42,
    ),
  )

/**
 * The size of a number that stands above its label, in text sizes, or null
 * when the row has no room for that. The name is never cut for it.
 */
const getLargeValueSize = ({
  players,
  rowHeight,
  rowWidth,
}: {
  players: RowPlayer[]
  rowHeight: number
  rowWidth: number
}) => {
  const labelHeight = players.some(({ label }) => label)
    ? 0.95
    : 0
  const size = Math.min(
    MAXIMUM_LARGE_VALUE,
    (Math.min(MAXIMUM_ROW_HEIGHT, rowHeight) -
      0.5 -
      labelHeight) /
      1.15,
    ...players.map(
      ({ name, value = "" }) =>
        (rowWidth - 5 - name.length * 0.65) /
        (Math.max(1, String(value).length) * 0.65),
    ),
  )
  return size >= MINIMUM_LARGE_VALUE ? size : null
}

/** A name this long may end in an ellipsis before a player is left out. */
const SHORTENED_NAME_LENGTH = 9

const chooseRowsForNames = ({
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
    return {
      columns: 1,
      largeValueSize: null,
      scale: 1,
      visibleCount: 0,
    }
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
  if (best.scale >= MINIMUM_SCALE) {
    const rows = Math.ceil(count / best.columns)
    const textSize = best.scale * fontSize
    return {
      ...best,
      largeValueSize: getLargeValueSize({
        players,
        rowHeight:
          (height - (rows - 1) * ROW_GAP) / rows / textSize,
        rowWidth: getColumnWidth(best.columns) / textSize,
      }),
      visibleCount: count,
    }
  }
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
    largeValueSize: null,
    scale: MINIMUM_SCALE,
    // The last place says how many are left out.
    visibleCount: Math.max(
      0,
      Math.min(count, rows * columns - 1),
    ),
  }
}

/**
 * Columns, the size of a row's text, the size of a number above its label,
 * and the number of players that finish on the panel. Everyone is shown in
 * the largest text that holds them all. When that text is too small to read,
 * long names are cut first. Only then do the last players become a count.
 */
export const chooseScoreRows = (
  options: Parameters<typeof chooseRowsForNames>[0],
) => {
  const rows = chooseRowsForNames(options)
  return rows.visibleCount === options.players.length
    ? rows
    : chooseRowsForNames({
        ...options,
        players: options.players.map((player) => ({
          ...player,
          name: player.name.slice(0, SHORTENED_NAME_LENGTH),
        })),
      })
}

/** More racers than this never stand in one row. */
const MAX_RACERS_PER_ROW = 5

/**
 * The racers in a row and the size of their names, so that the longest name
 * fits its box. Names too long for one row get two rows before small letters.
 */
export const chooseRaceLayout = ({
  names,
  width,
  fontSize,
}: {
  names: string[]
  width: number
  fontSize: number
}) => {
  const count = names.length
  const twoRows = Math.ceil(count / 2)
  const longestName = Math.max(
    ...names.map((name) => name.length),
  )
  const getScale = (racersPerRow: number) =>
    width === 0
      ? 1
      : Math.min(
          1,
          // The padding around the boxes and the gaps between them are not
          // for letters. The rest is the padding in a box and its letters.
          (width / fontSize -
            1.2 -
            (racersPerRow - 1) * 0.3) /
            racersPerRow /
            (0.4 + 0.7 * longestName),
        )
  const racersPerRow =
    count <= MAX_RACERS_PER_ROW &&
    getScale(count) >= MINIMUM_SCALE
      ? count
      : twoRows
  return {
    racersPerRow,
    scale: Math.max(MINIMUM_SCALE, getScale(racersPerRow)),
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
