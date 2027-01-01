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

/** Points close together along an SVG path of one M and then C commands. */
const getLinePoints = (path: string) => {
  const numbers = (path.match(/-?\d+\.\d+/g) ?? []).map(
    Number,
  )
  const read = (index: number) => numbers[index] ?? 0
  return Array.from(
    { length: (numbers.length - 2) / 6 },
    (_, segment) =>
      Array.from({ length: 501 }, (_, step) => {
        const progress = step / 500
        const rest = 1 - progress
        const mix = (axis: number) =>
          rest ** 3 * read(segment * 6 + axis) +
          3 *
            rest ** 2 *
            progress *
            read(segment * 6 + 2 + axis) +
          3 *
            rest *
            progress ** 2 *
            read(segment * 6 + 4 + axis) +
          progress ** 3 * read(segment * 6 + 6 + axis)
        return [mix(0), mix(1)] as const
      }),
  ).flat()
}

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
  })

  test.each([
    {
      name: "the dip that cut the line on the glass",
      temperatures: [
        43, 43, 42, 42, 41, 42, 44, 48, 51, 53, 55, 56, 56,
        56, 54,
      ],
    },
    {
      name: "a deep dip",
      temperatures: [40, 40, 0, 40, 40],
    },
    {
      name: "a one-hour dip on a flat day",
      temperatures: [
        42, 42, 42, 42, 40, 42, 42, 42, 42, 42, 42, 42, 42,
        42, 42,
      ],
    },
    {
      name: "a one-hour drop on a flat day",
      temperatures: [
        42, 42, 42, 42, 40, 40, 40, 40, 40, 40, 40, 40, 40,
        40, 40,
      ],
    },
    {
      name: "a dip in a short chart",
      temperatures: [40, 40, 0, 40, 40],
      height: 99,
    },
    {
      name: "a steep curve whose labels have no room to slide",
      temperatures: [100, 32, 100, 32, 100],
      width: 200,
    },
  ])("$name: no label touches or covers the line", ({
    temperatures,
    width = 436,
    height = 374,
  }) => {
    const elements = drawChart({
      temperatures,
      width,
      height,
    })
    const labels = elements.filter(
      ({ props }) =>
        typeof props.children === "string" &&
        props.children.endsWith("°"),
    )
    // Walk along the drawn path itself, not the code that placed the labels.
    const line = getLinePoints(
      String(
        elements.find(
          ({ type, props }) =>
            type === "path" && props.fill === "none",
        )?.props.d,
      ),
    )
    expect(labels.length).toBeGreaterThan(1)
    labels.forEach(({ props }) => {
      const left = Number(props.style?.left)
      const right = left + Number(props.style?.width)
      const top = Number(props.style?.top)
      const bottom = top + FONT_SIZES.temperatureFontSize
      const closest = Math.min(
        ...line.map(([lineX, lineY]) =>
          Math.hypot(
            Math.max(left - lineX, 0, lineX - right),
            Math.max(top - lineY, 0, lineY - bottom),
          ),
        ),
      )
      // Half of the 4 px line, and about 2 px of paper.
      expect(closest).toBeGreaterThan(3.8)
      expect(top).toBeGreaterThanOrEqual(0)
      // The hour labels and the rule over them stay clear.
      expect(bottom).toBeLessThan(height - 29)
      expect(props.style?.backgroundColor).toBeUndefined()
    })
  })

  test("a label stays near its dot, over a shallow dip and under a deep one", () => {
    const getLabelAndDot = ({
      temperatures,
      text,
    }: {
      temperatures: readonly number[]
      text: string
    }) => {
      const elements = drawChart({ temperatures })
      return {
        top: Number(
          elements.find(
            ({ props }) => props.children === text,
          )?.props.style?.top,
        ),
        dotY: Math.max(
          ...elements
            .filter(({ type }) => type === "circle")
            .map(({ props }) => Number(props.cy)),
        ),
      }
    }
    const shallow = getLabelAndDot({
      temperatures: [
        43, 43, 42, 42, 41, 42, 43, 48, 51, 53, 55, 56, 56,
        56, 54,
      ],
      text: "41°",
    })
    expect(shallow.top).toBeLessThan(shallow.dotY)
    expect(shallow.dotY - shallow.top).toBeLessThan(60)
    const deep = getLabelAndDot({
      temperatures: [
        42, 42, 42, 42, 40, 42, 42, 42, 42, 42, 42, 42, 42,
        42, 42,
      ],
      text: "40°",
    })
    expect(deep.top - deep.dotY).toBeCloseTo(8)
  })

  test("a label in a dip stays centered over its dot", () => {
    const elements = drawChart({
      temperatures: [40, 40, 0, 40, 40],
    })
    const style = elements.find(
      ({ props }) => props.children === "0°",
    )?.props.style
    const dots = elements.filter(
      ({ type }) => type === "circle",
    )
    expect(
      Number(style?.left) + Number(style?.width) / 2,
    ).toBeCloseTo(Number(dots[2]?.props.cx))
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
