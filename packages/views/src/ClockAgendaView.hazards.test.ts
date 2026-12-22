import { isValidElement, type ReactNode } from "react"
import { describe, expect, test } from "vitest"
import {
  type ClockAgendaForecast,
  ClockAgendaView,
} from "./ClockAgendaView.tsx"
import type { ViewColorMode } from "./viewProps.ts"

/** Every element in the returned tree, in document order. */
const collectElements = (
  node: ReactNode,
): readonly {
  type: unknown
  props: Record<string, unknown>
}[] => {
  if (Array.isArray(node)) {
    return node.flatMap(collectElements)
  }
  if (!isValidElement(node)) {
    return []
  }
  const props = node.props as Record<string, unknown>
  return [
    { type: node.type, props },
    ...collectElements(props.children as ReactNode),
  ]
}

const collectText = (
  node: ReactNode,
): readonly string[] => {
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

/** Fifteen wet hours that turn from rain to snow, with one high gust. */
const FRONT: ClockAgendaForecast = {
  currentTemperature: 36,
  condition: "cloudy",
  highTemperature: 37,
  lowTemperature: 18,
  highText: "37°",
  lowText: "18°",
  hours: Array.from({ length: 15 }, (_, index) => ({
    hourText: `${index + 1}`,
    temperature: 36 - index,
    temperatureText: `${36 - index}°`,
    // The peak hour is the last one, which has no label of its own.
    precipitationProbability: index === 14 ? 100 : 60,
    precipitationKind:
      index < 7 ? ("rain" as const) : ("snow" as const),
    ...(index === 4
      ? { highWindSpeed: 50, highWindText: "Gusts 50 mph" }
      : {}),
  })),
}

const CALM_FRONT: ClockAgendaForecast = {
  ...FRONT,
  hours: FRONT.hours.map(
    ({
      highWindSpeed: _highWindSpeed,
      highWindText: _highWindText,
      ...hour
    }) => hour,
  ),
}

const EVENTS = [
  { timeText: "9:00a", summary: "Dentist appointment" },
]

const drawPanel = ({
  colorMode,
  width = 800,
  height = 480,
  forecast = FRONT,
  events = [],
}: {
  colorMode: ViewColorMode
  width?: number
  height?: number
  forecast?: ClockAgendaForecast
  events?: typeof EVENTS
}) =>
  ClockAgendaView({
    width,
    height,
    colorMode,
    time: "5:10a",
    date: "Tuesday, December 22",
    temperatureText: "36°",
    conditionText: "Cloudy",
    forecast,
    events,
  })

/** The marks drawn beside the chance labels over the bars. */
const countChanceMarks = (node: ReactNode) =>
  collectElements(node).filter(
    ({ type, props }) =>
      type === "svg" && props.strokeWidth === 2.6,
  ).length

describe("ClockAgendaView hazards", () => {
  test("draws both hazard lines when the column has room", () => {
    const drawn = collectText(
      drawPanel({ colorMode: "grayscale4" }),
    )
    expect(drawn).toContain("Rain to snow 100%")
    expect(drawn).toContain("Gusts 50 mph")
    expect(drawn).toContain("Cloudy")
  })

  test("wind takes the only line, because the chart already shows what falls", () => {
    const drawn = collectText(
      drawPanel({
        colorMode: "grayscale4",
        events: EVENTS,
      }),
    )
    expect(drawn).toContain("Gusts 50 mph")
    expect(drawn).not.toContain("Rain to snow 100%")
    expect(drawn).toContain("Cloudy")
  })

  test("the condition's words give way to high wind, and only to high wind", () => {
    const windy = collectText(
      drawPanel({ colorMode: "spectra6", events: EVENTS }),
    )
    expect(windy).toContain("Gusts 50 mph")
    expect(windy).not.toContain("Cloudy")
    const calm = collectText(
      drawPanel({
        colorMode: "spectra6",
        events: EVENTS,
        forecast: CALM_FRONT,
      }),
    )
    expect(calm).toContain("Cloudy")
  })

  test("a narrow column names the peak's kind instead of cutting off the chance", () => {
    const drawn = collectText(
      drawPanel({ colorMode: "spectra6" }),
    )
    expect(drawn).toContain("Snow 100%")
    expect(drawn).not.toContain("Rain to snow 100%")
  })

  test("marks every labeled chance, or none when the stops are too close", () => {
    expect(
      countChanceMarks(
        drawPanel({ colorMode: "spectra6" }),
      ),
    ).toBe(5)
    expect(
      countChanceMarks(
        drawPanel({
          colorMode: "spectra6",
          width: 640,
          height: 400,
        }),
      ),
    ).toBe(0)
  })

  test("the closest two stops decide, because a short forecast spaces them unevenly", () => {
    // Seven hours label hours 0, 2, 3, 5, and 6: some stops are neighbors.
    const buildSevenHours = (
      precipitationProbability: number,
    ) => ({
      ...FRONT,
      hours: FRONT.hours.slice(0, 7).map((hour) => ({
        ...hour,
        precipitationProbability,
      })),
    })
    expect(
      countChanceMarks(
        drawPanel({
          colorMode: "spectra6",
          forecast: buildSevenHours(60),
        }),
      ),
    ).toBe(0)
    expect(
      countChanceMarks(
        drawPanel({
          colorMode: "grayscale4",
          width: 640,
          height: 400,
          forecast: buildSevenHours(100),
        }),
      ),
    ).toBe(0)
  })

  test("no mark is ever squeezed", () => {
    const marks = collectElements(
      drawPanel({ colorMode: "grayscale4" }),
    ).filter(
      ({ type, props }) =>
        type === "svg" &&
        (props.strokeWidth === 2.6 ||
          props.strokeWidth === 2.4),
    )
    expect(marks).toHaveLength(7)
    expect(
      marks.map(
        ({ props }) =>
          (props.style as { flexShrink?: number })
            ?.flexShrink,
      ),
    ).toEqual(marks.map(() => 0))
  })

  test("snow bars are open beside filled rain bars on gray panels", () => {
    const bars = collectElements(
      drawPanel({ colorMode: "grayscale4" }),
    ).filter(({ type }) => type === "rect")
    expect(bars.map(({ props }) => props.fill)).toEqual(
      FRONT.hours.map(({ precipitationKind }) =>
        precipitationKind === "snow"
          ? "#FFFFFF"
          : "#909090",
      ),
    )
  })
})
