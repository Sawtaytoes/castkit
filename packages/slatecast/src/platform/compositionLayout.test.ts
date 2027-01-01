import { expect, test } from "vitest"
import {
  type CompositionItem,
  chooseCompositionLayout,
} from "./compositionLayout.ts"

const printer = (key: string): CompositionItem => ({
  key,
  priority: 3,
  isPrinter: true,
  aspectRatio: 16 / 9,
  minimumWidth: 280,
  minimumHeight: 260,
})
const ai: CompositionItem = {
  key: "ai",
  priority: 1,
  isPrinter: false,
  minimumWidth: 240,
  minimumHeight: 370,
}
const choose = (
  items: CompositionItem[],
  width = 1920,
  height = 1000,
  mode: "cards" | "rail" | "adaptive" = "adaptive",
) =>
  chooseCompositionLayout({
    items,
    width,
    height,
    gap: 12,
    mode,
    measureFacts: () => 220,
  })
test("one camera receives a large area beside a vertical usage rail", () => {
  const layout = choose([printer("one"), ai])
  expect(layout?.id).toBe("rail")
  expect(layout?.cells.one?.gridColumn).toBe("1 / span 1")
  expect(layout?.cells.ai?.gridColumn).toBe("2 / span 1")
})
test("several cameras can use cards and keep every supporting component", () => {
  const layout = choose(
    [printer("one"), printer("two"), printer("three"), ai],
    1920,
    1000,
    "cards",
  )
  expect(layout?.id).toBe("cards")
  expect(Object.keys(layout?.cells ?? {})).toEqual([
    "one",
    "two",
    "three",
    "ai",
  ])
})
test("the remaining component fills the screen when printers disappear", () => {
  const layout = choose([ai], 1920, 1000, "rail")
  expect(layout?.id).toBe("cards")
  expect(layout?.cells.ai?.gridColumn).toBe("1 / span 1")
  expect(layout?.style.gridTemplateRows).toBe(
    "minmax(0, 1000fr)",
  )
})

const quotas = (
  rowCounts: number[] = [1, 1, 1],
): CompositionItem => ({
  key: "usage",
  priority: 1,
  isPrinter: false,
  minimumWidth: 320,
  minimumHeight: 104,
  insetWidth: 26,
  insetHeight: 26,
  usageRows: rowCounts.map((rowCount, index) => ({
    provider: {
      id: `account-${index}`,
      name: `Account ${index}`,
      isOk: true,
      windows: [],
    },
    rows: Array.from(
      { length: rowCount },
      (_unused, rowIndex) => ({
        usageWindow: {
          id: `quota-${rowIndex}`,
          label: "Weekly",
        },
        isEscalated: rowIndex > 0,
      }),
    ),
  })),
})
const cameras = ["one", "two", "three"].map((key) => ({
  ...printer(key),
  aspectRatio: 231 / 142,
  insetWidth: 26,
}))

test("a wide short viewport reclaims camera letterboxing for three full-width quota columns", () => {
  const layout = choose([...cameras, quotas()], 2024, 751)
  expect(layout?.id).toBe("cards")
  expect(layout?.cells.usage?.gridColumn).toBe("1 / span 3")
  expect(layout?.cells.usage?.gridRow).toBe("2 / span 1")
  const rail = choose(
    [...cameras, quotas()],
    2024,
    751,
    "rail",
  )
  const cameraArea = (candidate: typeof layout) =>
    candidate?.sections
      .filter((section) => section.priority === 3)
      .reduce((total, section) => {
        const width = Math.min(
          section.width,
          section.height * (section.aspectRatio ?? 1),
        )
        return (
          total +
          (width * width) / (section.aspectRatio ?? 1)
        )
      }, 0) ?? 0
  expect(cameraArea(layout)).toBeGreaterThan(
    cameraArea(rail),
  )
})

test("the supporting strip uses spare camera height to grow text without shrinking images", () => {
  const layout = choose([...cameras, quotas()], 2024, 1000)
  expect(layout?.cells.usage?.gridRow).toBe("2 / span 1")
  expect(
    layout?.sections.find(
      (section) => section.priority === 1,
    )?.width,
  ).toBeLessThanOrEqual(120)
})

test("quota fit budgets keep an account's multiple rows together", () => {
  const layout = choose(
    [...cameras, quotas([3, 1, 1])],
    2024,
    1000,
    "cards",
  )
  const quotaMinimum =
    layout?.sections.at(-1)?.minimumHeight
  expect(quotaMinimum).toBe(171)
  expect(
    layout?.sections.at(-1)?.height,
  ).toBeGreaterThanOrEqual(quotaMinimum ?? 0)
})

test("raising usage priority changes the space allocation before camera area", () => {
  const ordinary = choose([...cameras, quotas()], 2024, 751)
  const promoted = choose(
    [...cameras, { ...quotas(), priority: 4 }],
    2024,
    751,
  )
  expect(
    promoted?.sections.find(
      (section) => section.priority === 4,
    )?.width,
  ).toBe(200)
  expect(
    ordinary?.sections.find(
      (section) => section.priority === 1,
    )?.width,
  ).toBeLessThan(200)
})

test("manual rail remains available and one camera prefers its larger side-by-side area", () => {
  expect(
    choose([printer("one"), quotas()], 1920, 1000)?.id,
  ).toBe("rail")
  expect(
    choose([...cameras, quotas()], 2024, 751, "rail")?.id,
  ).toBe("rail")
})

test("compact music yields before required usage overflows and returns when room grows", () => {
  const music: CompositionItem = {
    key: "music",
    priority: 0,
    isPrinter: false,
    isOptional: true,
    minimumWidth: 240,
    minimumHeight: 112,
  }
  expect(
    choose([ai, music], 360, 400)?.cells.music?.display,
  ).toBe("none")
  expect(
    choose([ai, music], 1024, 600)?.cells.music?.display,
  ).not.toBe("none")
  const points: CompositionItem = {
    key: "points",
    priority: 1,
    isPrinter: false,
    minimumWidth: 240,
    minimumHeight: 72,
    summaryHeight: 72,
  }
  const tight = choose([ai, music, points], 360, 440)
  expect(tight?.cells.music?.display).toBe("none")
  expect(tight?.cells.points?.gridColumn).toBe("1 / -1")
})

test("spare height buys complete queue rows after normal usage and every child fit", () => {
  const music: CompositionItem = {
    key: "music",
    priority: 0,
    isPrinter: false,
    isOptional: true,
    queueRowCount: 20,
    minimumWidth: 240,
    minimumHeight: 138,
    insetHeight: 26,
  }
  const points: CompositionItem = {
    key: "points",
    priority: 1,
    isPrinter: false,
    pointsCount: 3,
    minimumWidth: 240,
    minimumHeight: 180,
    insetWidth: 26,
    insetHeight: 26,
  }
  const layout = choose(
    [quotas([2, 1, 1]), points, music],
    720,
    900,
  )
  expect(
    layout?.sections.find(
      (section) => section.priority === -1,
    )?.height,
  ).toBeGreaterThanOrEqual(1)
  expect(layout?.cells.music?.display).not.toBe("none")
})

test("a wide short desk sets panels side by side when a tall music card shows more songs", () => {
  // A panel the composition cannot model, such as a runtime plugin, is scored by its area.
  const accounts: CompositionItem = {
    key: "accounts",
    priority: 1,
    isPrinter: false,
    minimumWidth: 240,
    minimumHeight: 180,
    insetWidth: 26,
    insetHeight: 26,
  }
  const points: CompositionItem = {
    key: "points",
    priority: 1,
    isPrinter: false,
    pointsCount: 3,
    minimumWidth: 240,
    minimumHeight: 180,
    insetWidth: 26,
    insetHeight: 26,
  }
  const music = (
    queueRowCount: number,
    priority = 0,
  ): CompositionItem => ({
    key: "music",
    priority,
    isPrinter: false,
    isOptional: true,
    queueRowCount,
    minimumWidth: 240,
    minimumHeight: 138,
    insetWidth: 26,
    insetHeight: 26,
  })
  const columns = (
    items: CompositionItem[],
    width: number,
    height: number,
  ) =>
    String(
      choose(items, width, height)?.style
        .gridTemplateColumns,
    ).split("minmax").length - 1
  // Stacked, the music strip would show two songs beside empty space.
  expect(
    columns([accounts, points, music(20)], 996, 572),
  ).toBe(3)
  expect(
    columns([accounts, points, music(20)], 996, 546),
  ).toBe(3)
  expect(
    columns([accounts, points, music(20)], 1244, 684),
  ).toBe(3)
  // When a wide card shows the whole short queue, its extra width wins the tie.
  expect(
    columns([accounts, points, music(5)], 1252, 692),
  ).toBe(1)
  // A portrait window spans its last panel, here music, across the width.
  expect(
    choose([accounts, points, music(20)], 720, 900)?.cells
      .music?.gridColumn,
  ).toBe("1 / span 2")
  // An alert panel ranks above supporting work, so it keeps its share
  // rather than shrinking to its minimum for the queue.
  const alerts: CompositionItem = {
    key: "alerts",
    priority: 4,
    isPrinter: false,
    minimumWidth: 220,
    minimumHeight: 120,
    insetWidth: 26,
    insetHeight: 26,
  }
  expect(
    choose([alerts, music(10)], 720, 900)?.style
      .gridTemplateRows,
  ).toBe("minmax(0, 900fr)")
  // At this desk size, queue rows break ties last, so a long queue takes no
  // room from printers, even below a music panel that ranks with or above them.
  for (const priority of [1, 3, 4]) {
    const printers = (queueRowCount: number) =>
      choose(
        [
          printer("one"),
          printer("two"),
          music(queueRowCount, priority),
        ],
        996,
        572,
      )?.style
    expect(printers(20)).toEqual(printers(1))
  }
})

test("music ranked above printers is credited only to its minimum width inside its padding and border", () => {
  const camera = (key: string): CompositionItem => ({
    ...printer(key),
    minimumWidth: 180,
    minimumHeight: 0,
    insetWidth: 26,
    insetHeight: 26,
  })
  const music: CompositionItem = {
    key: "music",
    priority: 4,
    isPrinter: false,
    isOptional: true,
    queueRowCount: 10,
    minimumWidth: 240,
    minimumHeight: 138,
    insetWidth: 26,
    insetHeight: 26,
  }
  // Crediting the player to 240 pixels inside its padding and border took a
  // 280-pixel rail and narrowed both cameras.
  expect(
    choose([camera("one"), camera("two"), music], 800, 480)
      ?.style.gridTemplateColumns,
  ).toBe(
    "minmax(0, 260fr) minmax(0, 260fr) minmax(0, 256fr)",
  )
})

test.each([
  1, 3,
])("a short rail with %i printers fits active rips before lower-priority quotas", (printerCount) => {
  const prints = Array.from(
    { length: printerCount },
    (_unused, index) => ({
      ...printer(`print-${index}`),
      minimumWidth: 180,
      minimumHeight: 0,
      insetWidth: 26,
    }),
  )
  const rip: CompositionItem = {
    key: "rip",
    priority: 2,
    isPrinter: false,
    ripCount: 2,
    minimumWidth: 240,
    minimumHeight: 180,
    insetWidth: 22,
    insetHeight: 50,
  }
  const usage = {
    ...quotas([1, 1, 1, 1]),
    minimumWidth: 160,
    insetWidth: 22,
    insetHeight: 22,
  }
  const layout = (items: CompositionItem[]) =>
    chooseCompositionLayout({
      width: 748,
      height: 184,
      gap: 12,
      items: [...prints, ...items],
      mode: "rail",
      measureFacts: () => (printerCount === 1 ? 100 : 0),
    })
  const prioritizeRips = layout([rip, usage])
  const prioritizeUsage = layout([
    { ...rip, priority: 1 },
    { ...usage, priority: 2 },
  ])
  const fitHeights = (candidate: typeof prioritizeRips) =>
    candidate?.sections
      .filter((section) => section.idealArea === 0)
      .map((section) => Math.round(section.height)) ?? []
  expect(fitHeights(prioritizeRips).slice(-2)).toEqual([
    94, 78,
  ])
  expect(fitHeights(prioritizeUsage).slice(-2)).toEqual([
    86, 86,
  ])
  expect(
    fitHeights(prioritizeRips).slice(0, printerCount),
  ).toEqual(
    fitHeights(prioritizeUsage).slice(0, printerCount),
  )
})

const fitted = (
  key: string,
  getContentHeight: (width: number) => number,
): CompositionItem => ({
  key,
  priority: 1,
  isPrinter: false,
  minimumWidth: 240,
  minimumHeight: 0,
  getContentHeight,
})

test("panels that know their height stack at full width, each with the height it needs", () => {
  const layout = choose(
    [
      fitted("alerts", () => 200),
      fitted("accounts", () => 100),
      fitted("gpus", () => 100),
    ],
    996,
    464,
  )
  expect(layout?.style.gridTemplateColumns).not.toContain(
    " minmax",
  )
  const [alerts = 0, accounts, gpus] = String(
    layout?.style.gridTemplateRows,
  )
    .matchAll(/([\d.]+)fr/g)
    .map((match) => Number(match[1]))
  expect(alerts).toBeCloseTo(220)
  expect(accounts).toBeCloseTo(110)
  expect(gpus).toBeCloseTo(110)
})

test("panels move side by side when full-width rows would not fit", () => {
  const layout = choose(
    ["alerts", "accounts", "gpus"].map((key) =>
      fitted(key, () => 300),
    ),
    996,
    464,
  )
  expect(
    new Set(
      Object.values(layout?.cells ?? {}).map(
        ({ gridRow }) => gridRow,
      ),
    ).size,
  ).toBe(1)
})

test("one panel can stand beside two cameras while the others share the row below", () => {
  const layout = choose(
    [
      printer("one"),
      printer("two"),
      fitted("alerts", () => 170),
      fitted("accounts", () => 150),
      fitted("gpus", () => 150),
    ],
    996,
    464,
  )
  const rowOf = (key: string) => layout?.cells[key]?.gridRow
  expect(rowOf("one")).toBe(rowOf("two"))
  const supporting = ["alerts", "accounts", "gpus"]
  expect(
    supporting.filter((key) => rowOf(key) === rowOf("one")),
  ).toHaveLength(1)
  expect(
    new Set(
      Object.values(layout?.cells ?? {}).map(
        ({ gridRow, gridColumn }) =>
          `${gridRow}:${gridColumn}`,
      ),
    ).size,
  ).toBe(5)
})
const tile = (key: string): CompositionItem => ({
  ...printer(key),
  isTile: true,
  minimumWidth: 180,
  minimumHeight: 0,
})
const spanOf = (gridColumn: unknown) =>
  String(gridColumn).split("span ")[1]
test.each(
  [
    { width: 1264, height: 784 },
    { width: 1008, height: 584 },
    { width: 700, height: 1100 },
  ].flatMap((size) =>
    (["cards", "rail", "adaptive"] as const).flatMap(
      (mode) =>
        [
          { name: "3 tiles", fullCards: 0, tiles: 3 },
          {
            name: "a full card and 2 tiles",
            fullCards: 1,
            tiles: 2,
          },
          {
            name: "2 full cards and 3 tiles",
            fullCards: 2,
            tiles: 3,
          },
          { name: "5 tiles", fullCards: 0, tiles: 5 },
          { name: "7 tiles", fullCards: 0, tiles: 7 },
        ].map((printers) => ({
          ...size,
          mode,
          ...printers,
        })),
    ),
  ),
)("printer tiles are all the same width: $name, $mode at $width × $height", ({
  width,
  height,
  mode,
  fullCards,
  tiles,
}) => {
  const tileItems = Array.from(
    { length: tiles },
    (_unused, index) => tile(`tile-${index}`),
  )
  const layout = choose(
    [
      ...Array.from(
        { length: fullCards },
        (_unused, index) => printer(`card-${index}`),
      ),
      ...tileItems,
      ai,
    ],
    width,
    height,
    mode,
  )
  const spans = tileItems.map(({ key }) =>
    spanOf(layout?.cells[key]?.gridColumn),
  )
  expect(spans).not.toContain(undefined)
  expect(new Set(spans).size).toBe(1)
})
test("five tiles on a wide display do not stand in one column", () => {
  const keys = ["one", "two", "three", "four", "five"]
  const layout = choose(keys.map(tile), 1264, 784)
  expect(
    new Set(
      keys.map((key) => layout?.cells[key]?.gridColumn),
    ).size,
  ).toBeGreaterThan(1)
})
