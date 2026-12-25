import { isValidElement, type ReactNode } from "react"
import { describe, expect, test } from "vitest"
import { buildSmoothLinePath } from "./clockAgendaForecast.ts"
import {
  ForecastChart,
  getMinimumForecastChartHeight,
} from "./ForecastChart.tsx"

type DrawnElement = {
  type: unknown
  props: Record<string, unknown> & {
    style?: Record<string, number | string>
    children?: ReactNode
  }
}

const collectElements = (
  node: ReactNode,
): readonly DrawnElement[] => {
  if (Array.isArray(node)) {
    return node.flatMap(collectElements)
  }
  if (!isValidElement(node)) {
    return []
  }
  const element = node as DrawnElement
  return [element].concat(
    collectElements(element.props.children),
  )
}

const FONT_SIZES = {
  temperatureFontSize: 24,
  chanceFontSize: 19,
  hourFontSize: 21,
}

const drawChart = ({
  temperatures,
  width = 436,
  height = 374,
  probability,
}: {
  temperatures: readonly number[]
  width?: number
  height?: number
  probability?: number
}) =>
  collectElements(
    ForecastChart({
      width,
      height,
      colorMode: "grayscale4",
      hours: temperatures.map((temperature, index) => ({
        hourText: `h${index}`,
        temperature,
        temperatureText: `${temperature}°`,
        precipitationProbability: probability,
      })),
      ...FONT_SIZES,
      isLabelKeptOffCurve: true,
    }),
  )

/** The left and right edge of each temperature label, in order. */
const getTemperatureLabelEdges = (
  elements: readonly DrawnElement[],
) =>
  elements
    .filter(
      ({ props }) =>
        typeof props.children === "string" &&
        props.children.endsWith("°"),
    )
    .map(({ props }) => ({
      left: Number(props.style?.left),
      right:
        Number(props.style?.left) +
        Number(props.style?.width),
    }))

describe("ForecastChart labels kept off the curve", () => {
  test.each([
    {
      name: "a steep rise and fall",
      hours: [-12, 20, 20, 20, -12],
    },
    { name: "two hours", hours: [100, 32] },
    {
      name: "a valley between two labels",
      hours: [
        10, -12, -12, -12, -12, 10, 10, 10, 10, 10, 10, 10,
        10, -12, 10,
      ],
    },
  ])("$name keeps every label on the chart and apart", ({
    hours,
  }) => {
    const edges = getTemperatureLabelEdges(
      drawChart({ temperatures: hours }),
    )
    expect(edges.length).toBeGreaterThan(1)
    edges.forEach(({ left, right }, index) => {
      expect(left).toBeGreaterThanOrEqual(0)
      expect(right).toBeLessThanOrEqual(436)
      expect(left).toBeGreaterThanOrEqual(
        edges[index - 1]?.right ?? 0,
      )
    })
  })

  test("slides a label to the side where the curve falls away", () => {
    const elements = drawChart({
      temperatures: [60, 50, 40, 30, 20],
    })
    const edges = getTemperatureLabelEdges(elements)
    const dots = elements.filter(
      ({ type }) => type === "circle",
    )
    const middle = edges[2] ?? { left: 0, right: 0 }
    expect(
      (middle.left + middle.right) / 2,
    ).toBeGreaterThan(Number(dots[2]?.props.cx))
    // It slid clear, so nothing has to cover the line.
    expect(
      elements.find(({ props }) => props.children === "40°")
        ?.props.style?.backgroundColor,
    ).toBeUndefined()
  })

  test("a label in a dip stays over its dot", () => {
    const elements = drawChart({
      temperatures: [40, 40, 0, 40, 40],
    })
    const label = elements.find(
      ({ props }) => props.children === "0°",
    )
    const lowestDot = Math.max(
      ...elements
        .filter(({ type }) => type === "circle")
        .map(({ props }) => Number(props.cy)),
    )
    expect(
      lowestDot - Number(label?.props.style?.top),
    ).toBeCloseTo(24 + 8)
    expect(label?.props.style?.backgroundColor).toBe(
      "#FFFFFF",
    )
  })
})

describe("getMinimumForecastChartHeight", () => {
  test.each([
    { isPrecipitationShown: true, probability: 60 },
    { isPrecipitationShown: false, probability: undefined },
  ])("the curve stays over the baseline with bars: $isPrecipitationShown", ({
    isPrecipitationShown,
    probability,
  }) => {
    const elements = drawChart({
      temperatures: [40, 38, 36, 34, 32],
      height: getMinimumForecastChartHeight({
        ...FONT_SIZES,
        isPrecipitationShown,
      }),
      probability,
    })
    const dotHeights = elements
      .filter(({ type }) => type === "circle")
      .map(({ props }) => Number(props.cy))
    const baseline = elements.find(
      ({ type }) => type === "line",
    )
    expect(Math.max(...dotHeights) + 5).toBeLessThan(
      Number(baseline?.props.y1),
    )
    expect(
      Math.max(...dotHeights) - Math.min(...dotHeights),
    ).toBeGreaterThanOrEqual(23)
  })
})

describe("buildSmoothLinePath", () => {
  test("a limited curve does not swing past a sharp turn", () => {
    const points = [0, 100, 100, 0].map(
      (coordinateY, index) => ({
        coordinateX: index * 10,
        coordinateY,
      }),
    )
    const getLowestY = (isOvershootLimited: boolean) =>
      Math.max(
        ...(
          buildSmoothLinePath({
            points,
            isOvershootLimited,
          }).match(/-?\d+\.\d+/g) ?? []
        )
          .filter((_, index) => index % 2 === 1)
          .map(Number),
      )
    expect(getLowestY(false)).toBeGreaterThan(100)
    expect(getLowestY(true)).toBe(100)
  })
})
