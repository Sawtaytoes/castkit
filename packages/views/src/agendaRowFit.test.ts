import { isValidElement, type ReactNode } from "react"
import { describe, expect, test } from "vitest"
import { expandComponent } from "./__tests__/setup/expandComponent.ts"
import { AgendaView } from "./AgendaView.tsx"
import {
  type ClockAgendaEvent,
  type ClockAgendaForecast,
  ClockAgendaView,
} from "./ClockAgendaView.tsx"
import {
  PhotoAgendaView,
  splitDateLines,
} from "./PhotoAgendaView.tsx"
import { getToneRoles } from "./toneRoles.ts"
import { countRowsThatFit } from "./viewStyles.ts"

/**
 * A view is a pure function of its props, so these call it directly and read
 * the element tree it returns. What they guard is the one thing a panel cannot
 * recover from: a row the layout starts and the glass edge cuts in half. The
 * counts below are not arbitrary — they are what each real panel holds, so a
 * font or gap change that quietly costs a row fails here instead of on a wall.
 */

/** Every string in the returned tree, in document order. */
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
  if (isValidElement(node)) {
    return collectText(
      (node.props as { children?: ReactNode }).children,
    )
  }
  return []
}

/** The event summaries a view actually drew. */
const getDrawnSummaries = ({
  node,
  events,
}: {
  node: ReactNode
  events: readonly ClockAgendaEvent[]
}) => {
  const drawnText = new Set(collectText(node))
  return events
    .map((event) => event.summary)
    .filter((summary) => drawnText.has(summary))
}

const EVENTS: readonly ClockAgendaEvent[] = [
  { timeText: "12:00 PM", summary: "First" },
  { timeText: "12:40 PM", summary: "Second" },
  { timeText: "1:45 PM", summary: "Third" },
  { timeText: "3:15 PM", summary: "Fourth" },
  { timeText: "6:00 PM", summary: "Fifth" },
  { timeText: "8:30 PM", summary: "Sixth" },
]

const M5PAPER = {
  width: 960,
  height: 540,
  colorMode: "monochrome",
} as const

const IMPRESSION = {
  width: 800,
  height: 480,
  colorMode: "spectra6",
} as const

const PHAT = {
  width: 250,
  height: 122,
  colorMode: "monochrome",
} as const

describe("countRowsThatFit", () => {
  test("counts only the rows that finish inside the height", () => {
    expect(
      countRowsThatFit({
        availableHeight: 100,
        rowHeight: 30,
      }),
    ).toBe(3)
  })

  test("a height too short for one row draws none", () => {
    expect(
      countRowsThatFit({
        availableHeight: 20,
        rowHeight: 30,
      }),
    ).toBe(0)
  })

  test("a zero row height cannot divide, so nothing fits", () => {
    expect(
      countRowsThatFit({
        availableHeight: 100,
        rowHeight: 0,
      }),
    ).toBe(0)
  })
})

describe("ClockAgendaView keeps every drawn row on the panel", () => {
  test("the 960x540 M5Paper draws the three most imminent events", () => {
    const node = ClockAgendaView({
      ...M5PAPER,
      time: "12:58 AM",
      date: "Monday, September 14",
      temperatureText: "71°",
      conditionText: "Clear night",
      events: EVENTS,
    })
    expect(
      getDrawnSummaries({ node, events: EVENTS }),
    ).toEqual(["First", "Second", "Third"])
  })

  test("the 800x480 Impression draws three", () => {
    const node = ClockAgendaView({
      ...IMPRESSION,
      time: "12:45 AM",
      date: "Thursday, July 2",
      temperatureText: "71°",
      conditionText: "Clear night",
      events: EVENTS,
    })
    expect(
      getDrawnSummaries({ node, events: EVENTS }).length,
    ).toBe(3)
  })

  test("the boxed agenda on an 800x480 four-gray panel still draws three", () => {
    const node = ClockAgendaView({
      width: 800,
      height: 480,
      colorMode: "grayscale4",
      time: "12:45a",
      date: "Thursday, July 2",
      temperatureText: "71°",
      conditionText: "Clear night",
      events: EVENTS,
    })
    expect(
      getDrawnSummaries({ node, events: EVENTS }),
    ).toEqual(["First", "Second", "Third"])
  })

  test("the boxed agenda on the 960x540 sixteen-gray M5Paper still draws three", () => {
    const node = ClockAgendaView({
      ...M5PAPER,
      colorMode: "grayscale",
      time: "12:58a",
      date: "Monday, September 14",
      temperatureText: "71°",
      conditionText: "Clear night",
      events: EVENTS,
    })
    expect(
      getDrawnSummaries({ node, events: EVENTS }),
    ).toEqual(["First", "Second", "Third"])
  })

  test("the 250x122 pHAT draws three", () => {
    const node = ClockAgendaView({
      ...PHAT,
      time: "12:45a",
      date: "Th-02",
      temperatureText: "71°",
      conditionText: "Clear",
      events: EVENTS,
    })
    expect(
      getDrawnSummaries({ node, events: EVENTS }).length,
    ).toBe(3)
  })

  test("fewer events than the panel holds are all drawn", () => {
    const twoEvents = EVENTS.slice(0, 2)
    const node = ClockAgendaView({
      ...M5PAPER,
      time: "12:58 AM",
      date: "Monday, September 14",
      temperatureText: "71°",
      conditionText: "Clear night",
      events: twoEvents,
    })
    expect(
      getDrawnSummaries({ node, events: twoEvents }),
    ).toEqual(["First", "Second"])
  })

  test("a free day draws no agenda, so the view reads as the weather clock", () => {
    const node = ClockAgendaView({
      ...M5PAPER,
      time: "12:58 AM",
      date: "Monday, September 14",
      temperatureText: "71°",
      conditionText: "Clear night",
      events: [],
    })
    expect(collectText(node)).toEqual([
      "12:58 AM",
      "Monday, September 14",
      "71°",
      "Clear night",
    ])
  })

  test("a day with events draws them with no Today heading", () => {
    const node = ClockAgendaView({
      ...M5PAPER,
      colorMode: "grayscale",
      time: "12:58 AM",
      date: "Monday, September 14",
      events: EVENTS.slice(0, 2),
    })
    expect(collectText(node)).toEqual([
      "12:58 AM",
      "Monday, September 14",
      "12:00 PM",
      "First",
      "12:40 PM",
      "Second",
    ])
  })
})

/** The `maxWidth` of the element that draws `text`, or undefined. */
const findMaxWidthOfText = ({
  node,
  text,
}: {
  node: ReactNode
  text: string
}): number | undefined => {
  if (Array.isArray(node)) {
    return node
      .map((child) =>
        findMaxWidthOfText({ node: child, text }),
      )
      .find((width) => width !== undefined)
  }
  if (!isValidElement(node)) {
    return undefined
  }
  const props = node.props as {
    children?: ReactNode
    style?: { maxWidth?: number }
  }
  if (props.children === text) {
    return props.style?.maxWidth
  }
  return findMaxWidthOfText({ node: props.children, text })
}

describe("ClockAgendaView leaves a long summary its width", () => {
  /*
   * "Neighborhood Book Club Gathering" is 32 characters and 565 px wide in
   * bold Atkinson Hyperlegible at the 34 px an 800x480 panel's rows use
   * (measured with Satori). Before the agenda box existed the summary had
   * 592 px; the box, the next-event bar, and their padding must not cost a
   * 32-character summary its last word.
   */
  test.each([
    "grayscale4",
    "grayscale",
    "monochrome",
    "spectra6",
  ] as const)("a 32-character summary finishes at 800x480 on %s", (colorMode) => {
    const summary = "Neighborhood Book Club Gathering"
    const node = ClockAgendaView({
      width: 800,
      height: 480,
      colorMode,
      time: "1:16a",
      date: "Monday, December 14",
      temperatureText: "34°",
      conditionText: "Partly cloudy",
      events: [{ timeText: "12:40p", summary }],
    })

    expect(
      findMaxWidthOfText({ node, text: summary }),
    ).toBeGreaterThanOrEqual(565)
  })
})

describe("AgendaView keeps every drawn row on the panel", () => {
  test("the 800x480 Impression draws five", () => {
    const node = AgendaView({
      ...IMPRESSION,
      date: "Thursday, July 2",
      temperatureText: "71°",
      conditionText: "Clear night",
      events: EVENTS,
      emptyText: "Nothing else today",
    })
    expect(
      getDrawnSummaries({ node, events: EVENTS }).length,
    ).toBe(5)
  })

  test("the 250x122 pHAT draws three", () => {
    const node = AgendaView({
      ...PHAT,
      date: "Th-02",
      temperatureText: "71°",
      conditionText: "Clear",
      events: EVENTS,
      emptyText: "Nothing else today",
    })
    expect(
      getDrawnSummaries({ node, events: EVENTS }).length,
    ).toBe(3)
  })

  test("only a genuinely free day says there is nothing left", () => {
    const freeDay = AgendaView({
      ...M5PAPER,
      date: "Monday, September 14",
      events: [],
      emptyText: "Nothing else today",
    })
    expect(collectText(freeDay)).toContain(
      "Nothing else today",
    )

    const busyDay = AgendaView({
      ...M5PAPER,
      date: "Monday, September 14",
      events: EVENTS,
      emptyText: "Nothing else today",
    })
    expect(collectText(busyDay)).not.toContain(
      "Nothing else today",
    )
  })
})

describe("PhotoAgendaView keeps every drawn row on the panel", () => {
  test("the Kitchen visible window draws all six events beside the photo", () => {
    const node = PhotoAgendaView({
      width: 678,
      height: 416,
      colorMode: "spectra6",
      photoDataUri: "data:image/png;base64,AAAA",
      date: "Thursday, July 2",
      temperatureText: "71°",
      conditionText: "Clear night",
      events: EVENTS,
      emptyText: "Nothing else today",
    })

    expect(collectText(node)).not.toContain("Today")
    expect(
      getDrawnSummaries({ node, events: EVENTS }),
    ).toEqual([
      "First",
      "Second",
      "Third",
      "Fourth",
      "Fifth",
      "Sixth",
    ])
  })

  test("a free day keeps the photo and says there is nothing left", () => {
    const node = PhotoAgendaView({
      width: 678,
      height: 416,
      colorMode: "spectra6",
      photoDataUri: "data:image/png;base64,AAAA",
      date: "Thursday, July 2",
      events: [],
      emptyText: "Nothing else today",
    })

    expect(collectText(node)).toContain(
      "Nothing else today",
    )
  })
})

describe("PhotoAgendaView shows the whole date", () => {
  test("a long weekday and month break onto two whole lines", () => {
    expect(
      splitDateLines({
        date: "Wednesday, September 30",
        fontSize: 37,
        availableWidth: 317,
      }),
    ).toEqual(["Wednesday", "September 30"])
  })

  test("a numeric date stays on one line", () => {
    expect(
      splitDateLines({
        date: "11/10/2026",
        fontSize: 37,
        availableWidth: 317,
      }),
    ).toEqual(["11/10/2026"])
  })

  test("a date that fits at full size stays on one line", () => {
    expect(
      splitDateLines({
        date: "Friday, July 10",
        fontSize: 37,
        availableWidth: 317,
      }),
    ).toEqual(["Friday, July 10"])
  })

  test("a short date costs no agenda row", () => {
    const eightEvents = [
      ...EVENTS,
      { timeText: "9:00 PM", summary: "Seventh" },
      { timeText: "9:30 PM", summary: "Eighth" },
    ]
    const countDrawn = (date: string) =>
      getDrawnSummaries({
        node: PhotoAgendaView({
          width: 678,
          height: 416,
          colorMode: "spectra6",
          photoDataUri: "data:image/png;base64,AAAA",
          date,
          temperatureText: "71°",
          conditionText: "Clear night",
          events: eightEvents,
          emptyText: "Nothing else today",
        }),
        events: eightEvents,
      }).length
    expect(countDrawn("Friday, July 10")).toBe(
      countDrawn("11/10/2026"),
    )
    expect(countDrawn("Monday, March 15")).toBe(
      countDrawn("11/10/2026"),
    )
    expect(countDrawn("Monday, March 22")).toBe(
      countDrawn("11/10/2026"),
    )
    expect(countDrawn("Friday, July 10")).toBeGreaterThan(
      countDrawn("Wednesday, September 30"),
    )
  })

  test("the Kitchen rail draws the weekday and the month on their own lines", () => {
    const node = PhotoAgendaView({
      width: 678,
      height: 416,
      colorMode: "spectra6",
      photoDataUri: "data:image/png;base64,AAAA",
      date: "Wednesday, September 30",
      events: EVENTS,
      emptyText: "Nothing else today",
    })

    const text = collectText(node)
    expect(text).toContain("Wednesday")
    expect(text).toContain("September 30")
  })
})

const SAMPLE_FORECAST: ClockAgendaForecast = {
  currentTemperature: 30,
  condition: "partlycloudy",
  highTemperature: 42,
  lowTemperature: 29,
  highText: "42°",
  lowText: "29°",
  hours: [
    {
      hourText: "8a",
      temperature: 30,
      temperatureText: "30°",
      precipitationProbability: 0,
    },
    {
      hourText: "9a",
      temperature: 32,
      temperatureText: "32°",
      precipitationProbability: 0,
    },
    {
      hourText: "10a",
      temperature: 35,
      temperatureText: "35°",
      precipitationProbability: 5,
    },
    {
      hourText: "11a",
      temperature: 37,
      temperatureText: "37°",
      precipitationProbability: 10,
    },
    {
      hourText: "12p",
      temperature: 39,
      temperatureText: "39°",
      precipitationProbability: 20,
    },
    {
      hourText: "1p",
      temperature: 41,
      temperatureText: "41°",
      precipitationProbability: 35,
    },
    {
      hourText: "2p",
      temperature: 42,
      temperatureText: "42°",
      precipitationProbability: 50,
    },
    {
      hourText: "3p",
      temperature: 41,
      temperatureText: "41°",
      precipitationProbability: 60,
    },
    {
      hourText: "4p",
      temperature: 39,
      temperatureText: "39°",
      precipitationProbability: 60,
    },
    {
      hourText: "5p",
      temperature: 37,
      temperatureText: "37°",
      precipitationProbability: 45,
    },
    {
      hourText: "6p",
      temperature: 35,
      temperatureText: "35°",
      precipitationProbability: 30,
    },
    {
      hourText: "7p",
      temperature: 34,
      temperatureText: "34°",
      precipitationProbability: 20,
    },
    {
      hourText: "8p",
      temperature: 33,
      temperatureText: "33°",
      precipitationProbability: 10,
    },
    {
      hourText: "9p",
      temperature: 32,
      temperatureText: "32°",
      precipitationProbability: 5,
    },
    {
      hourText: "10p",
      temperature: 31,
      temperatureText: "31°",
      precipitationProbability: 0,
    },
  ],
}

const findStyleOfText = ({
  node,
  text,
}: {
  node: ReactNode
  text: string
}): Record<string, unknown> | undefined => {
  if (Array.isArray(node)) {
    return node
      .map((child) =>
        findStyleOfText({ node: child, text }),
      )
      .find((style) => style !== undefined)
  }
  if (!isValidElement(node)) {
    return undefined
  }
  const props = node.props as {
    children?: ReactNode
    style?: Record<string, unknown>
  }
  if (props.children === text) {
    return props.style
  }
  return findStyleOfText({ node: props.children, text })
}

describe("ClockAgendaView forecast layout on large panels", () => {
  test.each([
    "grayscale4",
    "monochrome",
    "spectra6",
  ] as const)("draws three agenda rows and the black weekday pill at 800x480 on %s", (colorMode) => {
    const node = ClockAgendaView({
      width: 800,
      height: 480,
      colorMode,
      time: "7:30a",
      date: "Monday, December 14",
      temperatureText: "30°",
      conditionText: "Partly cloudy",
      forecast: SAMPLE_FORECAST,
      events: EVENTS,
    })

    expect(
      getDrawnSummaries({ node, events: EVENTS }),
    ).toEqual(["First", "Second", "Third"])
    const pillStyle = findStyleOfText({ node, text: "MON" })
    const expectedTones = getToneRoles({ colorMode })
    expect(pillStyle?.backgroundColor).toBe(
      expectedTones.ink,
    )
    expect(pillStyle?.color).toBe(expectedTones.paper)
    const drawn = collectText(node)
    expect(drawn).toContain("Dec 14")
    expect(drawn).toContain("60%")
    expect(drawn).toContain("42°")
    expect(drawn).toContain("29°")
  })

  test("draws four agenda rows on the 960x540 sixteen-gray M5Paper", () => {
    const node = ClockAgendaView({
      ...M5PAPER,
      colorMode: "grayscale",
      time: "7:30a",
      date: "Monday, December 14",
      temperatureText: "30°",
      conditionText: "Partly cloudy",
      forecast: SAMPLE_FORECAST,
      events: EVENTS,
    })

    expect(
      getDrawnSummaries({ node, events: EVENTS }),
    ).toEqual(["First", "Second", "Third", "Fourth"])
    expect(
      findStyleOfText({ node, text: ":" })?.color,
    ).toBe("#555555")
    expect(
      findStyleOfText({ node, text: "a" })?.color,
    ).toBe("#555555")
  })

  test("omits rain percentages on a dry day below 20%", () => {
    const dryForecast: ClockAgendaForecast = {
      ...SAMPLE_FORECAST,
      hours: SAMPLE_FORECAST.hours.map((hour) => ({
        ...hour,
        precipitationProbability: 15,
      })),
    }
    const node = ClockAgendaView({
      width: 800,
      height: 480,
      colorMode: "grayscale4",
      time: "7:30a",
      date: "Wednesday, December 16",
      temperatureText: "27°",
      conditionText: "Clear",
      forecast: dryForecast,
      events: EVENTS.slice(0, 3),
    })

    const drawn = collectText(node)
    expect(drawn.some((text) => text.endsWith("%"))).toBe(
      false,
    )
  })

  test("leaves a 32-character summary enough width in the forecast layout", () => {
    const summary = "Neighborhood Book Club Gathering"
    const node = ClockAgendaView({
      width: 800,
      height: 480,
      colorMode: "grayscale4",
      time: "7:30a",
      date: "Monday, December 14",
      temperatureText: "30°",
      conditionText: "Partly cloudy",
      forecast: SAMPLE_FORECAST,
      events: [{ timeText: "12:40p", summary }],
    })

    expect(
      findMaxWidthOfText({ node, text: summary }),
    ).toBeGreaterThanOrEqual(565)
  })

  test("stays on the classic compact layout below 640x400 even when forecast data arrives", () => {
    const node = ClockAgendaView({
      ...PHAT,
      time: "7:30a",
      date: "Mo-14",
      temperatureText: "30°",
      conditionText: "Clear",
      forecast: SAMPLE_FORECAST,
      events: EVENTS,
    })

    expect(collectText(node)).not.toContain("60%")
    expect(
      getDrawnSummaries({ node, events: EVENTS }).length,
    ).toBe(3)
  })

  test("caps and clamps rain bar widths inside the chart when only two upcoming hours exist", () => {
    const collectSvgRects = (
      unexpandedNode: ReactNode,
    ): readonly { barX: number; barWidth: number }[] => {
      const node = expandComponent(unexpandedNode)
      if (Array.isArray(node)) {
        return node.flatMap(collectSvgRects)
      }
      if (!isValidElement(node)) {
        return []
      }
      const props = node.props as {
        children?: ReactNode
        x?: number
        width?: number
      }
      const own =
        node.type === "rect" &&
        typeof props.x === "number" &&
        typeof props.width === "number"
          ? [{ barX: props.x, barWidth: props.width }]
          : []
      return own.concat(collectSvgRects(props.children))
    }

    const twoHourForecast: ClockAgendaForecast = {
      ...SAMPLE_FORECAST,
      hours: [
        {
          hourText: "9a",
          temperature: 32,
          temperatureText: "32°",
          precipitationProbability: 40,
        },
        {
          hourText: "10a",
          temperature: 35,
          temperatureText: "35°",
          precipitationProbability: 60,
        },
      ],
    }
    const node = ClockAgendaView({
      width: 800,
      height: 480,
      colorMode: "grayscale4",
      time: "7:30a",
      date: "Monday, December 14",
      temperatureText: "30°",
      conditionText: "Rainy",
      forecast: twoHourForecast,
      events: EVENTS.slice(0, 3),
    })

    const rects = collectSvgRects(node)
    expect(rects).toHaveLength(2)
    rects.forEach((bar) => {
      expect(bar.barWidth).toBeLessThanOrEqual(28)
      expect(bar.barX).toBeGreaterThanOrEqual(0)
      expect(bar.barX + bar.barWidth).toBeLessThanOrEqual(
        488,
      )
    })
  })
})
