/** Compact metadata and touch transport take the card's first 112 pixels. */
export const COMPACT_MUSIC_HEIGHT = 112
/** Upcoming section heading height, shared by measurement and composition scoring. */
export const COMPACT_QUEUE_HEADING_HEIGHT = 26
/** Only complete queue rows may consume the remaining card height. */
export const COMPACT_QUEUE_ROW_HEIGHT = 40
/** Wide height threshold that promotes large side artwork, waveform, and full transport. */
export const RICH_COMPACT_MUSIC_HEIGHT = 260
/** Wide height threshold that also shows volume and speaker-group controls. */
export const FULL_CONTROLS_COMPACT_MUSIC_HEIGHT = 320

/** The rendered card and composition scorer use the same two-dimensional budget. */
export const getCompactMusicLayout = ({
  width,
  height,
}: {
  width: number
  height: number
}) => {
  const isWide = width >= 720
  const isRoomy = height >= 170
  const hasRichControls =
    isWide && height >= RICH_COMPACT_MUSIC_HEIGHT
  const hasVolumeControls =
    isWide && height >= FULL_CONTROLS_COMPACT_MUSIC_HEIGHT
  const primaryWidth = hasRichControls
    ? Math.min(760, Math.max(480, Math.round(width * 0.4)))
    : Math.min(480, width * 0.4)
  const queueColumns = isWide
    ? Math.max(
        1,
        Math.floor((width - primaryWidth - 45) / 240),
      )
    : 1
  const queueRowHeight = isWide
    ? 58
    : COMPACT_QUEUE_ROW_HEIGHT
  const queueRows = isWide
    ? Math.max(
        0,
        Math.floor(
          (height - COMPACT_QUEUE_HEADING_HEIGHT) /
            queueRowHeight,
        ),
      )
    : countCompactQueueRows(height)
  const artworkSize = !isWide
    ? 64
    : hasRichControls
      ? Math.max(
          180,
          Math.min(
            340,
            height - 20,
            Math.floor(primaryWidth * 0.44),
          ),
        )
      : height > 220
        ? Math.max(144, Math.min(196, height - 52))
        : Math.max(
            64,
            Math.min(144, height - (isRoomy ? 52 : 44)),
          )
  return {
    isWide,
    isRoomy,
    hasRichControls,
    hasVolumeControls,
    primaryWidth,
    artworkSize,
    queueColumns,
    queueRowHeight,
    queueRows,
    queueCount: queueRows * queueColumns,
  }
}

/** Use only the columns the visible upcoming items actually fill. */
export const countVisibleQueueColumns = ({
  maxColumns,
  rowCount,
  itemCount,
}: {
  maxColumns: number
  rowCount: number
  itemCount: number
}) => {
  if (itemCount <= 0 || rowCount <= 0) {
    return 1
  }
  return Math.max(
    1,
    Math.min(maxColumns, Math.ceil(itemCount / rowCount)),
  )
}

/** Count the complete upcoming rows that fit after required player content. */
export const countCompactQueueRows = (height: number) =>
  Math.max(
    0,
    Math.floor(
      (height -
        COMPACT_MUSIC_HEIGHT -
        COMPACT_QUEUE_HEADING_HEIGHT) /
        COMPACT_QUEUE_ROW_HEIGHT,
    ),
  )
