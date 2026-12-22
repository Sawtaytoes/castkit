import {
  IMPRESSION_DEVICE,
  PHAT_DEVICE,
} from "@castkit/core/devices/device"
import type { ReactElement } from "react"
import { describe, expect, test } from "vitest"
import type { AgendaData } from "../state/viewDataStore.ts"
import {
  type ClockConfig,
  getIsAgendaView,
  getIsClockBearingView,
  renderViewElement,
} from "./registry.ts"

/** A Chicago 12-hour, long-date clock config (the shipped defaults). */
const CHICAGO_CLOCK: ClockConfig = {
  timeZone: "America/Chicago",
  isTwelveHour: true,
  isNumericDate: false,
}

/** Read the `events` prop the agenda view was handed. */
const getEventSummaries = (element: ReactElement) =>
  (
    element.props as {
      events: readonly { summary: string }[]
    }
  ).events.map((event) => event.summary)

/** Read the `time`/`date` props a clock view was handed. */
const getClockText = (element: ReactElement) =>
  element.props as { time: string; date: string }

describe("renderViewElement — Clock (Agenda)", () => {
  const now = new Date("2026-07-03T22:00:00-05:00")
  const agenda: AgendaData = {
    events: [
      {
        startMs: Date.parse("2026-07-03T00:00:00-05:00"),
        summary: "All-day thing",
        isAllDay: true,
      },
      {
        startMs: Date.parse("2026-07-03T17:00:00-05:00"),
        summary: "Past meeting",
        isAllDay: false,
      },
      {
        startMs: Date.parse("2026-07-03T23:30:00-05:00"),
        summary: "Later tonight",
        isAllDay: false,
      },
    ],
  }

  test("keeps all-day + future events, drops started timed events", () => {
    const element = renderViewElement({
      viewName: "Clock (Agenda)",
      device: PHAT_DEVICE,
      now,
      clock: CHICAGO_CLOCK,
      agenda,
    })
    expect(getEventSummaries(element)).toEqual([
      "All-day thing",
      "Later tonight",
    ])
  })

  test("the clockless Agenda view selects the same events", () => {
    const element = renderViewElement({
      viewName: "Agenda",
      device: IMPRESSION_DEVICE,
      now,
      clock: CHICAGO_CLOCK,
      agenda,
    })
    expect(getEventSummaries(element)).toEqual([
      "All-day thing",
      "Later tonight",
    ])
  })

  test("the Agenda view is handed a date but never a time", () => {
    const props = renderViewElement({
      viewName: "Agenda",
      device: IMPRESSION_DEVICE,
      now,
      clock: CHICAGO_CLOCK,
      agenda,
    }).props as { date: string; time?: string }
    // A time prop would have to be re-rendered every minute — the whole reason
    // this view exists is that it does not.
    expect(props.time).toBeUndefined()
    expect(props.date).toBe("Friday, July 3")
  })

  test("the Agenda view falls back to its empty text with nothing left today", () => {
    const props = renderViewElement({
      viewName: "Agenda",
      device: IMPRESSION_DEVICE,
      now,
      clock: CHICAGO_CLOCK,
      agenda: { events: [] },
    }).props as {
      events: readonly unknown[]
      emptyText: string
    }
    expect(props.events).toEqual([])
    expect(props.emptyText).toBe("Nothing else today")
  })

  test("the photo-agenda view is clockless and keeps the photo", () => {
    const props = renderViewElement({
      viewName: "Photo Frame (Agenda)",
      device: IMPRESSION_DEVICE,
      now,
      clock: CHICAGO_CLOCK,
      agenda,
      photoFrame: {
        photoDataUri: "data:image/png;base64,AAAA",
        assetId: "asset-1",
        fetchedAtMs: 1_000,
      },
    }).props as {
      date: string
      time?: string
      photoDataUri?: string
      events: readonly { summary: string }[]
    }

    expect(props.time).toBeUndefined()
    expect(props.date).toBe("Friday, July 3")
    expect(props.photoDataUri).toBe(
      "data:image/png;base64,AAAA",
    )
    expect(
      props.events.map((event) => event.summary),
    ).toEqual(["All-day thing", "Later tonight"])
  })
})

describe("agenda + clock-bearing view classification", () => {
  test("Agenda renders agenda data without joining the minute tick", () => {
    expect(getIsAgendaView("Agenda")).toBe(true)
    expect(getIsClockBearingView("Agenda")).toBe(false)
  })

  test("Clock (Agenda) is both an agenda view and clock-bearing", () => {
    expect(getIsAgendaView("Clock (Agenda)")).toBe(true)
    expect(getIsClockBearingView("Clock (Agenda)")).toBe(
      true,
    )
  })

  test("Photo Frame (Agenda) is an agenda view without joining the minute tick", () => {
    expect(getIsAgendaView("Photo Frame (Agenda)")).toBe(
      true,
    )
    expect(
      getIsClockBearingView("Photo Frame (Agenda)"),
    ).toBe(false)
  })

  test("a photo view is neither", () => {
    expect(getIsAgendaView("Photo Frame")).toBe(false)
    expect(getIsClockBearingView("Photo Frame")).toBe(false)
  })
})

describe("renderViewElement — clock config", () => {
  // 2026-07-03 22:00 Chicago (CDT, -05:00) — a Friday.
  const now = new Date("2026-07-03T22:00:00-05:00")

  test("12-hour + long date on the large Clock view", () => {
    const { time, date } = getClockText(
      renderViewElement({
        viewName: "Clock",
        device: IMPRESSION_DEVICE,
        now,
        clock: CHICAGO_CLOCK,
      }),
    )
    expect(time).toBe("10:00p")
    expect(date).toBe("Friday, July 3")
  })

  test("24-hour + numeric date honor the resolved config", () => {
    const { time, date } = getClockText(
      renderViewElement({
        viewName: "Clock",
        device: IMPRESSION_DEVICE,
        now,
        clock: {
          timeZone: "America/Chicago",
          isTwelveHour: false,
          isNumericDate: true,
        },
      }),
    )
    expect(time).toBe("22:00")
    expect(date).toBe("7/3/2026")
  })

  test("the timezone shifts the rendered wall-clock time", () => {
    const { time } = getClockText(
      renderViewElement({
        viewName: "Clock",
        device: IMPRESSION_DEVICE,
        now,
        clock: {
          timeZone: "America/New_York",
          isTwelveHour: true,
          isNumericDate: false,
        },
      }),
    )
    // 22:00 Chicago is 23:00 in New York.
    expect(time).toBe("11:00p")
  })
})

describe("renderViewElement — Clock (Agenda) forecast slice", () => {
  const now = new Date("2026-12-14T07:30:00-06:00")
  const weather = {
    temperatureText: "30°",
    conditionText: "Partly cloudy",
    condition: "partlycloudy" as const,
    forecast: {
      currentTemperature: 30,
      highTemperature: 42,
      lowTemperature: 29,
      hourly: [
        {
          startMs: Date.parse("2026-12-14T07:00:00-06:00"),
          temperature: 29,
          precipitationProbability: 0,
        },
        {
          startMs: Date.parse("2026-12-14T08:00:00-06:00"),
          temperature: 31,
          precipitationProbability: 10,
        },
        {
          startMs: Date.parse("2026-12-14T12:00:00-06:00"),
          temperature: 39,
          precipitationProbability: 45,
        },
      ],
    },
  }

  test("filters past hours, formats hour labels in panel timezone, and passes header date parts", () => {
    const props = renderViewElement({
      viewName: "Clock (Agenda)",
      device: IMPRESSION_DEVICE,
      now,
      clock: CHICAGO_CLOCK,
      weather,
    }).props as {
      weekdayShort?: string
      shortDate?: string
      forecast?: {
        highText: string
        lowText: string
        condition?: string
        hours: readonly {
          hourText: string
          temperatureText: string
          precipitationProbability?: number
        }[]
      }
    }

    expect(props.weekdayShort).toBe("MON")
    expect(props.shortDate).toBe("Dec 14")
    expect(props.forecast).toEqual({
      currentTemperature: 30,
      condition: "partlycloudy",
      highTemperature: 42,
      lowTemperature: 29,
      highText: "42°",
      lowText: "29°",
      hours: [
        {
          hourText: "8a",
          temperature: 31,
          temperatureText: "31°",
          precipitationProbability: 10,
        },
        {
          hourText: "12p",
          temperature: 39,
          temperatureText: "39°",
          precipitationProbability: 45,
        },
      ],
    })
  })

  test("formats forecast hours as 24-hour and keeps numeric shortDate when configured", () => {
    const props = renderViewElement({
      viewName: "Clock (Agenda)",
      device: IMPRESSION_DEVICE,
      now,
      clock: {
        timeZone: "America/Chicago",
        isTwelveHour: false,
        isNumericDate: true,
      },
      weather,
    }).props as {
      shortDate?: string
      forecast?: { hours: readonly { hourText: string }[] }
    }

    expect(props.shortDate).toBe("12/14/2026")
    expect(
      props.forecast?.hours.map((hour) => hour.hourText),
    ).toEqual(["08", "12"])
  })

  test("hands each forecast hour its precipitation kind and high wind", () => {
    const props = renderViewElement({
      viewName: "Clock (Agenda)",
      device: IMPRESSION_DEVICE,
      now,
      clock: CHICAGO_CLOCK,
      weather: {
        ...weather,
        forecast: {
          ...weather.forecast,
          temperatureUnit: "°F",
          windSpeedUnit: "mph",
          hourly: [
            {
              startMs: now.getTime() + 3_600_000,
              temperature: 31,
              condition: "windy",
              precipitationProbability: 60,
              windSpeed: 22,
              windGustSpeed: 45,
            },
            {
              startMs: now.getTime() + 7_200_000,
              temperature: 39,
              condition: "rainy",
              precipitationProbability: 40,
              windSpeed: 10,
              windGustSpeed: 20,
            },
          ],
        },
      },
    }).props as {
      forecast?: { hours: readonly object[] }
    }

    expect(props.forecast?.hours[0]).toMatchObject({
      precipitationKind: "snow",
      highWindSpeed: 45,
      highWindText: "Gusts 45 mph",
    })
    expect(props.forecast?.hours[1]).toMatchObject({
      precipitationKind: "rain",
    })
    expect(props.forecast?.hours[1]).not.toHaveProperty(
      "highWindText",
    )
  })

  test("omits forecast props on compact panels", () => {
    const props = renderViewElement({
      viewName: "Clock (Agenda)",
      device: PHAT_DEVICE,
      now,
      clock: CHICAGO_CLOCK,
      weather,
    }).props as { forecast?: unknown }

    expect(props.forecast).toBeUndefined()
  })

  test("ignores out-of-range numeric startMs without throwing RangeError", () => {
    const props = renderViewElement({
      viewName: "Clock (Agenda)",
      device: IMPRESSION_DEVICE,
      now,
      clock: CHICAGO_CLOCK,
      weather: {
        ...weather,
        forecast: {
          ...weather.forecast,
          hourly: [
            { startMs: 1e20, temperature: 31 },
            { startMs: 1e20 + 1e8, temperature: 32 },
          ],
        },
      },
    }).props as { forecast?: unknown }

    expect(props.forecast).toBeUndefined()
  })
})
