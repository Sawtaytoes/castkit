import { isValidElement, type ReactNode } from "react"
import { describe, expect, test } from "vitest"
import { expandComponent } from "./__tests__/setup/expandComponent.ts"
import { ClockAgendaPortrait } from "./ClockAgendaPortrait.tsx"
import {
  type ClockAgendaForecast,
  ClockAgendaView,
  type ClockAgendaViewProps,
} from "./ClockAgendaView.tsx"
import {
  ForecastChart,
  getMinimumForecastChartHeight,
} from "./ForecastChart.tsx"

const collectText = (
  unexpandedNode: ReactNode,
): readonly string[] => {
  const node = expandComponent(unexpandedNode)
  if (typeof node === "string") {
    return [node]
  }
  if (Array.isArray(node)) {
    return node.flatMap(collectText)
  }
  return isValidElement(node)
    ? collectText(
        (node.props as { children?: ReactNode }).children,
      )
    : []
}

/** The props of the chart the view draws, before the chart expands. */
const findChart = (
  node: ReactNode,
): Parameters<typeof ForecastChart>[0] | undefined => {
  if (Array.isArray(node)) {
    return node
      .map(findChart)
      .find((chart) => chart !== undefined)
  }
  if (!isValidElement(node)) {
    return undefined
  }
  if (node.type === ForecastChart) {
    return node.props as Parameters<typeof ForecastChart>[0]
  }
  return typeof node.type === "function"
    ? findChart(expandComponent(node))
    : findChart(
        (node.props as { children?: ReactNode }).children,
      )
}

const FORECAST: ClockAgendaForecast = {
  currentTemperature: 36,
  condition: "cloudy",
  highTemperature: 42,
  lowTemperature: 18,
  highText: "42°",
  lowText: "18°",
  hours: Array.from({ length: 15 }, (_, index) => ({
    hourText: `h${index}`,
    temperature: 40 - index,
    temperatureText: `${40 - index}°`,
    precipitationProbability: 60,
    precipitationKind: "rain" as const,
    ...(index === 4
      ? { highWindSpeed: 50, highWindText: "Gusts 50 mph" }
      : {}),
  })),
}

const EVENTS = [
  { timeText: "9:00a", summary: "First" },
  { timeText: "10:00a", summary: "Second" },
  { timeText: "11:00a", summary: "Third" },
  { timeText: "12:00p", summary: "Fourth" },
  { timeText: "1:00p", summary: "Fifth" },
  { timeText: "2:00p", summary: "Sixth" },
  { timeText: "3:00p", summary: "Seventh" },
  { timeText: "4:00p", summary: "Eighth" },
]

const drawPanel = (
  overrides: Partial<ClockAgendaViewProps> = {},
) =>
  ClockAgendaView({
    width: 480,
    height: 800,
    colorMode: "grayscale4",
    time: "10:45a",
    date: "Thursday, December 24",
    temperatureText: "36°",
    conditionText: "Cloudy",
    forecast: FORECAST,
    events: [],
    ...overrides,
  })

const getDrawnSummaries = (node: ReactNode) => {
  const drawn = new Set(collectText(node))
  return EVENTS.map(({ summary }) => summary).filter(
    (summary) => drawn.has(summary),
  )
}

describe("ClockAgendaView on a portrait panel", () => {
  test("a clearly tall panel stacks, and a nearly square or landscape one does not", () => {
    expect(drawPanel().type).toBe(ClockAgendaPortrait)
    expect(drawPanel({ height: 560 }).type).toBe("div")
    expect(
      drawPanel({ width: 800, height: 480 }).type,
    ).toBe("div")
  })

  test("draws the forecast graph, which needed 640 px of width before", () => {
    const drawn = collectText(drawPanel())
    expect(findChart(drawPanel())?.width).toBe(436)
    expect(drawn).toContain("36°")
    expect(drawn).toContain("Cloudy")
    expect(drawn).toContain("18°")
    expect(drawn).toContain("42°")
    expect(drawn).toContain("60%")
  })

  test("has room for both hazard lines beside a full agenda", () => {
    const drawn = collectText(drawPanel({ events: EVENTS }))
    expect(drawn).toContain("Gusts 50 mph")
    expect(drawn).toContain("Rain 60%")
  })

  test("draws only the rows that finish, and the chart keeps a readable height", () => {
    const node = drawPanel({ events: EVENTS })
    expect(getDrawnSummaries(node)).toEqual([
      "First",
      "Second",
      "Third",
      "Fourth",
    ])
    expect(findChart(node)?.height).toBeGreaterThanOrEqual(
      173,
    )
  })

  test("the chart grows into the space a free day leaves", () => {
    const getChartHeight = (eventCount: number) =>
      findChart(
        drawPanel({ events: EVENTS.slice(0, eventCount) }),
      )?.height ?? 0
    expect(getChartHeight(0)).toBeGreaterThan(
      getChartHeight(1),
    )
    expect(getChartHeight(1)).toBeGreaterThan(
      getChartHeight(3),
    )
  })

  test("a two-line summary costs the rows it takes", () => {
    const longSummary =
      "Pick up library holds before they close"
    const drawn = drawPanel({
      events: [
        { timeText: "8:00a", summary: longSummary },
        ...EVENTS,
      ],
    })
    expect(collectText(drawn)).toContain(longSummary)
    expect(getDrawnSummaries(drawn)).toEqual([
      "First",
      "Second",
    ])
  })

  test("without a forecast the agenda takes the space the chart would", () => {
    const node = drawPanel({
      forecast: undefined,
      events: EVENTS,
    })
    expect(findChart(node)).toBeUndefined()
    expect(getDrawnSummaries(node)).toHaveLength(8)
  })

  test.each(
    [
      { width: 400, height: 500 },
      { width: 480, height: 800 },
      { width: 540, height: 960 },
      { width: 1200, height: 1600 },
    ].flatMap((size) =>
      (
        [
          "grayscale",
          "grayscale4",
          "monochrome",
          "spectra6",
        ] as const
      ).flatMap((colorMode) =>
        [0, 1, 8].map((eventCount) => ({
          ...size,
          colorMode,
          eventCount,
        })),
      ),
    ),
  )("the graph has room for its labels on $width x $height in $colorMode with $eventCount events", ({
    eventCount,
    ...panel
  }) => {
    const node = drawPanel({
      ...panel,
      events: EVENTS.slice(0, eventCount),
    })
    const chart = findChart(node)
    expect(chart).toBeDefined()
    expect(chart?.height).toBeGreaterThanOrEqual(
      chart
        ? getMinimumForecastChartHeight({
            ...chart,
            isPrecipitationShown:
              chart.isPrecipitationShown ?? true,
          })
        : 0,
    )
    expect(
      getDrawnSummaries(node).length,
    ).toBeGreaterThanOrEqual(Math.min(1, eventCount))
    // A graph without its bars leaves the chance to the hazard line.
    expect(collectText(node)).toContain("Rain 60%")
  })
})
