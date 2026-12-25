import { isValidElement, type ReactNode } from "react"
import { describe, expect, test } from "vitest"
import { expandComponent } from "./__tests__/setup/expandComponent.ts"
import {
  type ClockAgendaForecast,
  ClockAgendaView,
} from "./ClockAgendaView.tsx"
import type { ViewColorMode } from "./viewProps.ts"

/** Every element in the returned tree, in document order. */
const collectElements = (
  unexpandedNode: ReactNode,
): readonly {
  type: unknown
  props: Record<string, unknown>
}[] => {
  const node = expandComponent(unexpandedNode)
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

  /**
   * The width Satori draws each bold glyph, in em, measured on 2026-12-22.
   * Kept apart from the view's own estimate, so a wrong estimate fails here.
   */
  const MEASURED_WIDTH_EM = {
    "20%": 2.24,
    "60%": 2.24,
    "80%": 2.23,
    "100%": 2.71,
  } as const

  const PANEL_SIZES = [
    { width: 640, height: 400 },
    // Marks only just fail to fit here, so a narrow estimate shows.
    { width: 684, height: 400 },
    { width: 800, height: 480 },
    { width: 960, height: 540 },
  ]
  const COLOR_MODES = [
    "grayscale",
    "grayscale4",
    "monochrome",
    "spectra6",
  ] as const

  test.each(
    PANEL_SIZES.flatMap((size) =>
      COLOR_MODES.map((colorMode) => ({
        ...size,
        colorMode,
      })),
    ),
  )("no chance label touches the next at $width x $height on $colorMode, at any forecast length", ({
    width,
    height,
    colorMode,
  }) => {
    const crowdedLabels = Array.from(
      { length: 14 },
      (_, index) => index + 2,
    ).flatMap((hourCount) =>
      ([20, 60, 80, 100] as const).flatMap(
        (precipitationProbability) => {
          const chanceText =
            `${precipitationProbability}%` as const
          const labels = collectElements(
            drawPanel({
              colorMode,
              width,
              height,
              forecast: {
                ...FRONT,
                hours: FRONT.hours
                  .slice(0, hourCount)
                  .map((hour) => ({
                    ...hour,
                    precipitationProbability,
                  })),
              },
            }),
          ).flatMap(({ props }) => {
            const style = props.style as
              | {
                  left: number
                  width: number
                  fontSize: number
                  position?: string
                }
              | undefined
            const text = collectText(
              props.children as ReactNode,
            )
            return style?.position === "absolute" &&
              text.length === 1 &&
              text[0] === chanceText
              ? [
                  {
                    center: style.left + style.width / 2,
                    drawnWidth:
                      style.fontSize *
                        MEASURED_WIDTH_EM[chanceText] +
                      (countChanceMarks(
                        props.children as ReactNode,
                      ) > 0
                        ? style.fontSize + 2
                        : 0),
                  },
                ]
              : []
          })
          expect(labels.length).toBeGreaterThan(1)
          // The chart is the panel less its margins, the left column, and a
          // gap. A label may pass its edge, but stays well inside the panel.
          const contentWidth =
            width - Math.round(width * 0.04) * 2
          const chartWidth =
            contentWidth -
            Math.round(contentWidth * 0.31) -
            20
          const spill = Math.max(
            ...labels.map(({ center, drawnWidth }) =>
              Math.max(
                drawnWidth / 2 - center,
                center + drawnWidth / 2 - chartWidth,
              ),
            ),
          )
          expect(spill).toBeLessThan(14)
          return labels
            .slice(1)
            .map((label, index) => ({
              hourCount,
              chanceText,
              gap:
                label.center -
                (labels[index]?.center ?? 0) -
                label.drawnWidth,
            }))
            .filter(({ gap }) => gap < 3)
        },
      ),
    )
    expect(crowdedLabels).toEqual([])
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
