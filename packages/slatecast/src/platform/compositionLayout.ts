import { defined } from "@castkit/sdk/defined"
import type { LayoutSection } from "@charcuterie/logic/core"
import { selectPriorityLayout } from "@charcuterie/logic/core"
import type { JSX } from "preact"
import {
  COMPACT_MUSIC_HEIGHT,
  getCompactMusicLayout,
} from "../views/compactMusicLayout.ts"
import {
  BASE_PROVIDER_HEADING_HEIGHT,
  getUsageRowHeight,
  placeSections,
} from "./aiUsageLayout.ts"
import type { selectProviderRows } from "./aiUsageRows.ts"
import {
  ALL_CHILDREN_ROW_HEIGHT,
  KID_CARD_MIN_HEIGHT,
  KID_CARD_MIN_WIDTH,
  KIDS_POINTS_GAP,
} from "./kidsPointsLayout.ts"
import type { PrinterDetailLevel } from "./printerContentFit.ts"
import { getRipStatusHeight } from "./ripPosterLayout.ts"

export type CompositionItem = {
  key: string
  priority: number
  isPrinter: boolean
  /** Drawn as one of several equal printer tiles, not as a full printer card. */
  isTile?: boolean
  isOptional?: boolean
  queueRowCount?: number
  ripCount?: number
  pointsCount?: number
  focusMinimumWidth?: number
  aspectRatio?: number
  minimumWidth: number
  minimumHeight: number
  usageRows?: ReturnType<typeof selectProviderRows>
  insetWidth?: number
  insetHeight?: number
  summaryHeight?: number
  /**
   * The content height this panel needs at a content width. A panel that
   * answers is scored by whether it fits, so it never takes room it cannot use.
   */
  getContentHeight?: (contentWidth: number) => number
}

/** The most printers that stand side by side. */
const MAXIMUM_PRINTER_COLUMNS = 4

/** A panel's default priority when it supports, rather than does, the work. */
const SUPPORTING_PRIORITY = 1

// Providers stay together, so a row count divided by columns is not a fit budget.
const usageHeight = (
  item: CompositionItem,
  width: number,
) => {
  const entries = item.usageRows ?? []
  const heights = entries.map(
    (entry) =>
      (BASE_PROVIDER_HEADING_HEIGHT +
        entry.rows.reduce(
          (total, row) => total + getUsageRowHeight(row),
          0,
        )) *
      0.65,
  )
  const candidates = heights
    .flatMap((_height, index) =>
      heights
        .slice(index)
        .map((_height, length) =>
          heights
            .slice(index, index + length + 1)
            .reduce((total, height) => total + height, 0),
        ),
    )
    .sort((first, second) => first - second)
  return (
    // clientHeight is rounded to whole pixels when the child measures its panel.
    Math.ceil(
      candidates.find(
        (height) =>
          placeSections({
            providerRows: entries,
            width: Math.max(
              0,
              width - (item.insetWidth ?? 0),
            ),
            height,
            isAdaptive: true,
            minimumScale: 0.65,
            hasViewHeading: false,
          }).hiddenRowCount === 0,
      ) ?? item.minimumHeight,
    ) + (item.insetHeight ?? 0)
  )
}

const ripStatusHeight = (
  item: CompositionItem,
  width: number,
) => {
  const inset = item.insetHeight ?? 0
  const { minimum, preferred } = getRipStatusHeight(
    width - (item.insetWidth ?? 0),
    item.ripCount ?? 0,
  )
  return {
    minimum: minimum + inset,
    preferred: preferred + inset,
  }
}

const minimumItemHeight = ({
  item,
  width,
}: {
  item: CompositionItem
  width: number
}) => {
  if (item.getContentHeight)
    return (
      item.getContentHeight(
        width - (item.insetWidth ?? 0),
      ) + (item.insetHeight ?? 0)
    )
  if (item.usageRows) return usageHeight(item, width)
  if (item.ripCount)
    return ripStatusHeight(item, width).minimum
  if (item.pointsCount) {
    const columns = Math.floor(
      (width - (item.insetWidth ?? 0) + KIDS_POINTS_GAP) /
        (KID_CARD_MIN_WIDTH + KIDS_POINTS_GAP),
    )
    const boardRows = Math.ceil(
      item.pointsCount / Math.max(1, columns),
    )
    const boardHeight =
      columns > 0
        ? boardRows * KID_CARD_MIN_HEIGHT +
          (boardRows - 1) * KIDS_POINTS_GAP
        : Number.POSITIVE_INFINITY
    const rowsHeight =
      item.pointsCount * ALL_CHILDREN_ROW_HEIGHT +
      (item.pointsCount - 1) * KIDS_POINTS_GAP
    return (
      Math.min(boardHeight, rowsHeight) +
      (item.insetHeight ?? 0)
    )
  }
  return item.minimumHeight
}

/**
 * Put rows with different column widths on one grid. Each cell edge becomes a
 * grid line, and a cell spans the tracks between its edges.
 */
const placeRows = ({
  rows,
  gap,
}: {
  rows: {
    height: number
    cells: { key: string; width: number }[]
  }[]
  gap: number
}) => {
  // Edges sit in the middle of a gap, so neighbors share one edge.
  const placed = rows.map((row) =>
    row.cells.map((cell, index) => {
      const start = row.cells
        .slice(0, index)
        .reduce(
          (total, item) => total + item.width + gap,
          0,
        )
      return {
        key: cell.key,
        start: Math.round(start),
        end: Math.round(start + cell.width + gap),
      }
    }),
  )
  // A track narrower than the gap would be negative, so close edges become one.
  const edges = placed
    .flat()
    .flatMap((cell) => [cell.start, cell.end])
    .toSorted((left, right) => left - right)
    .reduce<number[]>(
      (kept, edge) =>
        kept.length && edge - defined(kept.at(-1)) <= gap
          ? kept
          : kept.concat(edge),
      [],
    )
  const nearest = (edge: number) =>
    edges.reduce(
      (best, candidate, index) =>
        Math.abs(candidate - edge) <
        Math.abs(defined(edges[best]) - edge)
          ? index
          : best,
      0,
    )
  return {
    columns: edges
      .slice(1)
      .map(
        (edge, index) => edge - defined(edges[index]) - gap,
      ),
    rows: rows.map((row) => row.height),
    cells: placed.flatMap((row, rowIndex) =>
      row.map((cell) => {
        const column = nearest(cell.start)
        return {
          key: cell.key,
          column,
          row: rowIndex,
          columnSpan: nearest(cell.end) - column,
          rowSpan: 1,
        }
      }),
    ),
  }
}

/** Score the composition with the same policy each media card uses internally. */
const chooseMainCompositionLayout = ({
  width,
  height,
  gap,
  items,
  mode,
  measureFacts,
}: {
  width: number
  height: number
  gap: number
  items: readonly CompositionItem[]
  mode: "cards" | "rail" | "adaptive"
  measureFacts: (
    key: string,
    width: number,
    detailLevel?: PrinterDetailLevel,
  ) => number
}) => {
  const printers = items.filter((item) => item.isPrinter)
  const supporting = items.filter((item) => !item.isPrinter)
  // A last tile that spans the empty cells would draw larger text than the
  // other tiles. A last full card may span them.
  const hasUnevenTiles = (columnCount: number) =>
    printers.length % columnCount !== 0 &&
    printers.at(-1)?.isTile === true &&
    printers.filter((printer) => printer.isTile).length > 1
  // A few printers always have a layout without an empty cell. With more
  // printers than fit in one row, an empty cell is better than one column.
  const isSkipped = (columnCount: number) =>
    hasUnevenTiles(columnCount) &&
    printers.length <= MAXIMUM_PRINTER_COLUMNS
  const getPrinterSpan = (
    index: number,
    columnCount: number,
  ) =>
    index === printers.length - 1 &&
    !hasUnevenTiles(columnCount)
      ? columnCount - (index % columnCount)
      : 1
  const lowestPriority = Math.min(
    0,
    ...items.map((item) => item.priority),
  )
  const hasCompactMusic = items.some(
    (item) => item.isOptional,
  )
  const highestPrinterPriority = Math.max(
    0,
    ...printers.map((printer) => printer.priority),
  )
  const makeCandidate = ({
    id,
    columns,
    rows,
    cells,
  }: {
    id: "cards" | "rail"
    columns: number[]
    rows: number[]
    cells: {
      key: string
      column: number
      row: number
      columnSpan: number
      rowSpan: number
    }[]
  }) =>
    ([0, 1, 2, 3] as const).map((detailLevel) => {
      const sections: LayoutSection[] = cells.flatMap(
        (cell) => {
          const item = items.find(
            (item) => item.key === cell.key,
          )
          if (!item) return []
          const cellWidth =
            columns
              .slice(
                cell.column,
                cell.column + cell.columnSpan,
              )
              .reduce((total, value) => total + value, 0) +
            gap * (cell.columnSpan - 1)
          const cellHeight =
            rows
              .slice(cell.row, cell.row + cell.rowSpan)
              .reduce((total, value) => total + value, 0) +
            gap * (cell.rowSpan - 1)
          const contentWidth = Math.max(
            0,
            cellWidth - (item.insetWidth ?? 0),
          )
          const minimumHeight = minimumItemHeight({
            item,
            width: cellWidth,
          })
          const usage = item.usageRows
            ? placeSections({
                providerRows: item.usageRows,
                width: contentWidth,
                height: Math.max(
                  0,
                  cellHeight - (item.insetHeight ?? 0),
                ),
                isAdaptive: true,
                minimumScale: 0.65,
                hasViewHeading: false,
              })
            : undefined
          const factsHeight = item.isPrinter
            ? measureFacts(item.key, cellWidth, detailLevel)
            : 0
          return [
            ...(item.isOptional && item.queueRowCount
              ? [
                  {
                    priority: lowestPriority - 1,
                    width: 1,
                    height: Math.min(
                      item.queueRowCount,
                      getCompactMusicLayout({
                        width:
                          cellWidth -
                          (item.insetWidth ?? 0),
                        height:
                          cellHeight -
                          (item.insetHeight ?? 0),
                      }).queueCount,
                    ),
                  },
                ]
              : []),
            // The player earns credit at its own priority only to its
            // minimum width. Width beyond that breaks ties after complete
            // queue rows, so a tall card that shows more songs beats a wide
            // card that shows a few beside empty space.
            ...(item.isOptional
              ? [
                  {
                    priority: lowestPriority - 2,
                    width: contentWidth,
                    height: Math.min(
                      COMPACT_MUSIC_HEIGHT,
                      Math.max(
                        0,
                        cellHeight -
                          (item.insetHeight ?? 0),
                      ),
                    ),
                    idealArea: 720 * COMPACT_MUSIC_HEIGHT,
                  },
                ]
              : []),
            {
              priority: item.priority,
              width: usage
                ? usage.scale * 100
                : item.getContentHeight
                  ? Math.min(
                      1,
                      cellHeight /
                        Math.max(1, minimumHeight),
                    ) * 100
                  : item.ripCount
                    ? 1
                    : contentWidth,
              height:
                usage || item.getContentHeight
                  ? 1
                  : item.isOptional
                    ? Math.min(
                        COMPACT_MUSIC_HEIGHT,
                        Math.max(
                          0,
                          cellHeight -
                            (item.insetHeight ?? 0),
                        ),
                      )
                    : Math.max(
                        0,
                        cellHeight -
                          factsHeight -
                          (item.isPrinter && detailLevel < 3
                            ? 12
                            : 0),
                      ),
              visibilityPriority: item.isPrinter
                ? 3
                : item.isOptional
                  ? 0
                  : undefined,
              isHidden: item.isPrinter && detailLevel === 3,
              minimumWidth:
                item.isPrinter && detailLevel < 3
                  ? 100
                  : undefined,
              minimumHeight:
                item.isPrinter && detailLevel < 3
                  ? 56
                  : undefined,
              aspectRatio: usage
                ? undefined
                : item.aspectRatio,
              // Compact music spends spare height after quotas fit at their
              // established 0.65 readable floor, rather than enlarging labels.
              idealArea: item.getContentHeight
                ? 100
                : usage
                  ? hasCompactMusic
                    ? 65
                    : item.priority > highestPrinterPriority
                      ? undefined
                      : 100
                  : item.isPrinter
                    ? undefined
                    : item.ripCount
                      ? ripStatusHeight(item, cellWidth)
                          .preferred
                      : item.isOptional
                        ? Math.max(
                            0,
                            item.minimumWidth -
                              (item.insetWidth ?? 0),
                          ) * COMPACT_MUSIC_HEIGHT
                        : // With compact music present, a supporting panel
                          // stops at three times its minimum so music can
                          // spend the spare room, as quotas stop at 0.65.
                          // A panel ranked above supporting work keeps its
                          // larger share.
                          item.minimumWidth *
                          item.minimumHeight *
                          (hasCompactMusic &&
                          item.priority <=
                            SUPPORTING_PRIORITY
                            ? 3
                            : 4),
            },
            {
              priority: 0,
              width: cellWidth,
              height: cellHeight,
              // This section enforces fit only. Scoring its rectangle would
              // reward a wider supporting strip for absorbing empty space.
              idealArea: 0,
              minimumWidth: item.minimumWidth,
              minimumHeight: Math.max(
                minimumHeight,
                factsHeight +
                  (item.isPrinter && detailLevel < 3
                    ? 68
                    : 0),
              ),
            },
            ...(item.isPrinter
              ? [
                  {
                    priority: 0,
                    visibilityPriority: 2,
                    isHidden: detailLevel >= 2,
                    width: 1,
                    height: 1,
                  },
                  {
                    priority: 0,
                    visibilityPriority: 1,
                    isHidden: detailLevel >= 1,
                    width: 1,
                    height: 1,
                  },
                ]
              : []),
          ]
        },
      )
      return {
        id,
        detailLevel,
        sections,
        style: {
          gridTemplateColumns: columns
            .map(
              (value) =>
                `minmax(0, ${Math.max(1, value)}fr)`,
            )
            .join(" "),
          gridTemplateRows: rows
            .map(
              (value) =>
                `minmax(0, ${Math.max(1, value)}fr)`,
            )
            .join(" "),
        } as JSX.CSSProperties,
        cells: Object.fromEntries(
          cells.map((cell) => [
            cell.key,
            {
              gridColumn: `${cell.column + 1} / span ${cell.columnSpan}`,
              gridRow: `${cell.row + 1} / span ${cell.rowSpan}`,
            } as JSX.CSSProperties,
          ]),
        ),
      }
    })
  // Vertical stacks can give rips room that a lower-priority panel has
  // above its readable minimum. Each supporting panel occupies one track.
  const withPrioritizedRipRows = (
    candidate: Parameters<typeof makeCandidate>[0],
    firstSupportingRow: number,
    supportingWidth: number,
    span = 1,
  ) => {
    const candidates = makeCandidate(candidate)
    const ripIndex = supporting.findIndex(
      (item) => item.ripCount,
    )
    const rip = supporting[ripIndex]
    if (!rip) return candidates

    const startOf = (index: number) =>
      firstSupportingRow + index * span
    const ripRow = startOf(ripIndex)
    const rows = candidate.rows.slice()
    const heightOf = (start: number) =>
      rows
        .slice(start, start + span)
        .reduce(
          (sum, value) => sum + value,
          gap * (span - 1),
        )
    const { minimum, preferred } = ripStatusHeight(
      rip,
      supportingWidth,
    )
    const donors = supporting
      .flatMap((item, index) => {
        if (item.priority >= rip.priority) return []
        const start = startOf(index)
        const boundary = Math.max(start, ripRow)
        // A rail boundary inside a printer span can move while all printer heights stay fixed.
        if (
          span > 1 &&
          (Math.abs(index - ripIndex) !== 1 ||
            boundary % supporting.length === 0)
        )
          return []
        const from =
          start > ripRow ? start : start + span - 1
        const to =
          start > ripRow ? ripRow + span - 1 : ripRow
        return [{ item, start, from, to }]
      })
      .sort(
        (left, right) =>
          left.item.priority - right.item.priority,
      )
    const transfer = (
      donor: (typeof donors)[number],
      minimumDonorHeight: number,
      target: number,
    ) => {
      const gained = Math.max(
        0,
        Math.min(
          heightOf(donor.start) - minimumDonorHeight,
          defined(rows[donor.from]) - 1,
          target - heightOf(ripRow),
        ),
      )
      rows[donor.from] = defined(rows[donor.from]) - gained
      rows[donor.to] = defined(rows[donor.to]) + gained
    }
    donors.forEach((donor) => {
      transfer(
        donor,
        minimumItemHeight({
          item: donor.item,
          width: supportingWidth,
        }),
        preferred,
      )
    })
    // If the readable minimums cannot all fit, the layout score decides
    // whether moving a shortfall to a lower-priority panel helps.
    donors.forEach((donor) => {
      transfer(
        donor,
        (donor.item.insetHeight ?? 0) + 44,
        minimum,
      )
    })
    return rows.some(
      (row, index) => row !== candidate.rows[index],
    )
      ? candidates.concat(
          makeCandidate({ ...candidate, rows }),
        )
      : candidates
  }
  const cardCandidates = Array.from(
    {
      length: Math.min(
        MAXIMUM_PRINTER_COLUMNS,
        Math.max(1, printers.length, supporting.length),
      ),
    },
    (_unused, index) => index + 1,
  ).flatMap((columnCount) => {
    if (isSkipped(columnCount)) return []
    const printerRows = Math.ceil(
      printers.length / columnCount,
    )
    const supportRows = Math.ceil(
      supporting.length / columnCount,
    )
    const columnWidth =
      (width - gap * (columnCount - 1)) / columnCount
    const minimumSupportHeight = Math.max(
      0,
      ...supporting.map((item, index) => {
        const span =
          index === supporting.length - 1
            ? columnCount - (index % columnCount)
            : 1
        const cellWidth =
          columnWidth * span + gap * (span - 1)
        return minimumItemHeight({ item, width: cellWidth })
      }),
    )
    const fittedPrinterHeight = Math.max(
      0,
      ...printers.map((item, index) => {
        const span = getPrinterSpan(index, columnCount)
        const cellWidth =
          columnWidth * span + gap * (span - 1)
        return (
          measureFacts(item.key, cellWidth) +
          (cellWidth - (item.insetWidth ?? 0)) /
            (item.aspectRatio ?? 16 / 9)
        )
      }),
    )
    const reclaimedHeight =
      (height -
        gap * Math.max(0, printerRows + supportRows - 1) -
        fittedPrinterHeight * printerRows) /
      Math.max(1, supportRows)
    const supportHeights =
      printerRows && supportRows
        ? [
            ...new Set([
              minimumSupportHeight,
              ...[1.2, 1.4, 1.6, 1.8, 2].map(
                (scale) => minimumSupportHeight * scale,
              ),
              Math.max(
                minimumSupportHeight,
                reclaimedHeight,
              ),
              200,
              280,
              360,
              Math.min(440, height / 2),
            ]),
          ]
        : [height]
    return supportHeights.flatMap((supportHeight) => {
      const rowCount = printerRows + supportRows
      const printerHeight = printerRows
        ? (height -
            gap * Math.max(0, rowCount - 1) -
            supportHeight * supportRows) /
          printerRows
        : 0
      const columns = Array.from(
        { length: columnCount },
        () =>
          (width - gap * (columnCount - 1)) / columnCount,
      )
      const rows = Array.from(
        { length: printerRows },
        () => printerHeight,
      ).concat(
        Array.from({ length: supportRows }, () =>
          printerRows
            ? supportHeight
            : (height - gap * (supportRows - 1)) /
              supportRows,
        ),
      )
      const cells = printers
        .map((item, index) => ({
          key: item.key,
          column: index % columnCount,
          row: Math.floor(index / columnCount),
          columnSpan: getPrinterSpan(index, columnCount),
          rowSpan: 1,
        }))
        .concat(
          supporting.map((item, index) => ({
            key: item.key,
            column: index % columnCount,
            row:
              printerRows + Math.floor(index / columnCount),
            columnSpan:
              index === supporting.length - 1
                ? columnCount - (index % columnCount)
                : 1,
            rowSpan: 1,
          })),
        )
      const candidate = {
        id: "cards" as const,
        columns,
        rows,
        cells,
      }
      return columnCount === 1
        ? withPrioritizedRipRows(
            candidate,
            printerRows,
            width,
          )
        : makeCandidate(candidate)
    })
  })
  // Full-width rows: each panel gets the height it needs, and they share the rest.
  const fittedRows =
    printers.length === 0 &&
    supporting.length > 1 &&
    supporting.some((item) => item.getContentHeight)
      ? (() => {
          const minimums = supporting.map((item) =>
            minimumItemHeight({ item, width }),
          )
          const room =
            height - gap * (supporting.length - 1)
          const needed = minimums.reduce(
            (total, value) => total + value,
            0,
          )
          return makeCandidate({
            id: "cards",
            columns: [width],
            rows: minimums.map(
              (minimum) =>
                minimum *
                Math.max(0, room / Math.max(1, needed)),
            ),
            cells: supporting.map((item, index) => ({
              key: item.key,
              column: 0,
              row: index,
              columnSpan: 1,
              rowSpan: 1,
            })),
          })
        })()
      : []
  // One panel stands beside the cameras, and the others share the row below.
  const sharedRows =
    printers.length > 0 &&
    printers.length <= 3 &&
    supporting.length > 1 &&
    supporting.some((item) => item.getContentHeight)
      ? supporting.flatMap((side) =>
          [side.minimumWidth, 280, 340].flatMap(
            (sideWidth) => {
              const below = supporting.filter(
                (item) => item !== side,
              )
              const printerWidth =
                (width -
                  sideWidth -
                  gap * printers.length) /
                printers.length
              if (printerWidth < 180) return []
              return [undefined, ...below].flatMap(
                (wider) => {
                  const totalShare =
                    below.length + (wider ? 0.25 : 0)
                  const belowWidths = below.map(
                    (item) =>
                      ((width - gap * (below.length - 1)) *
                        (item === wider ? 1.25 : 1)) /
                      totalShare,
                  )
                  const belowHeight = Math.max(
                    ...below.map((item, index) =>
                      minimumItemHeight({
                        item,
                        width: defined(belowWidths[index]),
                      }),
                    ),
                  )
                  const printerHeight = Math.max(
                    minimumItemHeight({
                      item: side,
                      width: sideWidth,
                    }),
                    ...printers.map(
                      (item) =>
                        measureFacts(
                          item.key,
                          printerWidth,
                        ) +
                        (printerWidth -
                          (item.insetWidth ?? 0)) /
                          (item.aspectRatio ?? 16 / 9),
                    ),
                  )
                  return [
                    belowHeight,
                    Math.max(
                      belowHeight,
                      height - gap - printerHeight,
                    ),
                  ].flatMap((lowerHeight) =>
                    makeCandidate({
                      id: "cards",
                      ...placeRows({
                        gap,
                        rows: [
                          {
                            height:
                              height - gap - lowerHeight,
                            cells: printers
                              .map((item) => ({
                                key: item.key,
                                width: printerWidth,
                              }))
                              .concat({
                                key: side.key,
                                width: sideWidth,
                              }),
                          },
                          {
                            height: lowerHeight,
                            cells: below.map(
                              (item, index) => ({
                                key: item.key,
                                width: defined(
                                  belowWidths[index],
                                ),
                              }),
                            ),
                          },
                        ],
                      }),
                    }),
                  )
                },
              )
            },
          ),
        )
      : []
  // Unequal supporting rows preserve a full points board before music spends spare height.
  const stackedCandidates =
    printers.length === 0 &&
    supporting.length > 1 &&
    supporting.some((item) => item.isOptional)
      ? supporting.flatMap((recipient) => {
          const minimums = supporting.map((item) =>
            minimumItemHeight({ item, width }),
          )
          const spare = Math.max(
            0,
            height -
              gap * (supporting.length - 1) -
              minimums.reduce(
                (total, value) => total + value,
                0,
              ),
          )
          return makeCandidate({
            id: "cards",
            columns: [width],
            rows: minimums.map(
              (minimum, index) =>
                (minimum +
                  (supporting[index]?.key === recipient.key
                    ? spare
                    : 0)) *
                Math.min(
                  1,
                  Math.max(
                    0,
                    height - gap * (supporting.length - 1),
                  ) /
                    Math.max(
                      1,
                      minimums.reduce(
                        (total, value) => total + value,
                        0,
                      ),
                    ),
                ),
            ),
            cells: supporting.map((item, index) => ({
              key: item.key,
              column: 0,
              row: index,
              columnSpan: 1,
              rowSpan: 1,
            })),
          })
        })
      : []
  const railCandidates =
    printers.length && supporting.length
      ? [280, 340, 420, 500, width * 0.32].flatMap(
          (railWidth) => {
            const columnCounts = Array.from(
              { length: Math.min(3, printers.length) },
              (_unused, index) => index + 1,
            )
            return columnCounts.flatMap((columnCount) => {
              if (isSkipped(columnCount)) return []
              const printerRows = Math.ceil(
                printers.length / columnCount,
              )
              // A common fine-grained grid lets printer and supporting groups span
              // different row counts while preserving DOM identity during reflow.
              const fineRowCount =
                printerRows * supporting.length
              const columns = Array.from(
                { length: columnCount },
                () =>
                  (width - railWidth - gap * columnCount) /
                  columnCount,
              ).concat(railWidth)
              const rows = Array.from(
                { length: fineRowCount },
                () =>
                  (height - gap * (fineRowCount - 1)) /
                  fineRowCount,
              )
              const cells = printers
                .map((item, index) => ({
                  key: item.key,
                  column: index % columnCount,
                  row:
                    Math.floor(index / columnCount) *
                    supporting.length,
                  columnSpan: getPrinterSpan(
                    index,
                    columnCount,
                  ),
                  rowSpan: supporting.length,
                }))
                .concat(
                  supporting.map((item, index) => ({
                    key: item.key,
                    column: columnCount,
                    row: index * printerRows,
                    columnSpan: 1,
                    rowSpan: printerRows,
                  })),
                )
              const candidate = {
                id: "rail" as const,
                columns,
                rows,
                cells,
              }
              return withPrioritizedRipRows(
                candidate,
                0,
                railWidth,
                printerRows,
              )
            })
          },
        )
      : []
  const candidates =
    mode === "cards"
      ? fittedRows.concat(
          cardCandidates,
          sharedRows,
          stackedCandidates,
        )
      : mode === "rail" && railCandidates.length
        ? railCandidates
        : fittedRows.concat(
            cardCandidates,
            sharedRows,
            stackedCandidates,
            railCandidates,
          )
  return selectPriorityLayout(candidates)
}

const chooseOptionalCompositionLayout = (
  input: Parameters<typeof chooseMainCompositionLayout>[0],
) => {
  const { items } = input
  const layout = chooseMainCompositionLayout(input)
  const optional = items.filter((item) => item.isOptional)
  if (!optional.length) return layout
  const reduced = chooseMainCompositionLayout({
    ...input,
    items: items.filter((item) => !item.isOptional),
  })
  if (!reduced) return layout
  const hiddenSections = optional.map((item) => ({
    priority: item.priority,
    visibilityPriority: 0,
    isHidden: true,
    width: 0,
    height: 0,
  }))
  const selected = selectPriorityLayout([
    ...(layout ? [layout] : []),
    {
      ...reduced,
      sections: reduced.sections.concat(hiddenSections),
      cells: {
        ...reduced.cells,
        ...Object.fromEntries(
          optional.map((item) => [
            item.key,
            { display: "none" } as JSX.CSSProperties,
          ]),
        ),
      },
    },
  ])
  return selected
}

/** Keep persistent summaries below the higher-priority work area. */
export const chooseCompositionLayout = (
  input: Parameters<typeof chooseMainCompositionLayout>[0],
) => {
  const { width, height, gap, items, mode, measureFacts } =
    input
  const summaries = items.filter(
    (item) => item.summaryHeight !== undefined,
  )
  const primary = items.filter(
    (item) => item.summaryHeight === undefined,
  )
  if (summaries.length && primary.length) {
    const layout = chooseOptionalCompositionLayout({
      width,
      height:
        height -
        summaries.reduce(
          (total, item) =>
            total + defined(item.summaryHeight) + gap,
          0,
        ),
      gap,
      items: primary,
      mode,
      measureFacts,
    })
    if (layout) {
      return {
        ...layout,
        style: {
          ...layout.style,
          gridTemplateRows: `${layout.style.gridTemplateRows} ${summaries.map((item) => `minmax(0, ${item.summaryHeight}fr)`).join(" ")}`,
        },
        cells: {
          ...layout.cells,
          ...Object.fromEntries(
            summaries.map((item, index) => [
              item.key,
              {
                gridColumn: "1 / -1",
                gridRow: `${index - summaries.length - 1} / span 1`,
              } as JSX.CSSProperties,
            ]),
          ),
        },
      }
    }
  }
  return chooseOptionalCompositionLayout(input)
}
