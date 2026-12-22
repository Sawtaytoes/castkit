import { describe, expect, test } from "vitest"
import {
  type ClockAgendaForecastHour,
  summarizeForecastPrecipitation,
  summarizeForecastWind,
} from "./clockAgendaForecast.ts"

const buildHour = (
  hourText: string,
  extra: Partial<ClockAgendaForecastHour> = {},
): ClockAgendaForecastHour => ({
  hourText,
  temperature: 30,
  temperatureText: "30°",
  ...extra,
})

describe("summarizeForecastPrecipitation", () => {
  test("names one kind, its peak chance, and the peak hour", () => {
    expect(
      summarizeForecastPrecipitation([
        buildHour("1a", { precipitationProbability: 10 }),
        buildHour("2a", {
          precipitationProbability: 40,
          precipitationKind: "rain",
        }),
        buildHour("3a", {
          precipitationProbability: 90,
          precipitationKind: "rain",
        }),
      ]),
    ).toEqual({
      text: "Rain 90%",
      hourText: "3a",
      markCondition: "rainy",
    })
  })

  test("names a changeover by its first and last kinds", () => {
    expect(
      summarizeForecastPrecipitation([
        buildHour("1a", {
          precipitationProbability: 50,
          precipitationKind: "rain",
        }),
        buildHour("2a", {
          precipitationProbability: 60,
          precipitationKind: "sleet",
        }),
        buildHour("3a", {
          precipitationProbability: 80,
          precipitationKind: "snow",
        }),
      ])?.text,
    ).toBe("Rain to snow 80%")
  })

  test("says Precip when no hour knows its kind, and nothing below 20%", () => {
    expect(
      summarizeForecastPrecipitation([
        buildHour("1a", { precipitationProbability: 30 }),
      ])?.text,
    ).toBe("Precip 30%")
    expect(
      summarizeForecastPrecipitation([
        buildHour("1a", { precipitationProbability: 19 }),
      ]),
    ).toBeUndefined()
  })
})

describe("summarizeForecastWind", () => {
  test("picks the strongest high-wind hour", () => {
    expect(
      summarizeForecastWind([
        buildHour("1p", {
          highWindSpeed: 41,
          highWindText: "Gusts 41 mph",
        }),
        buildHour("2p", {
          highWindSpeed: 52,
          highWindText: "Gusts 52 mph",
        }),
        buildHour("3p"),
      ]),
    ).toEqual({ text: "Gusts 52 mph", hourText: "2p" })
  })

  test("returns nothing when no hour reaches the threshold", () => {
    expect(
      summarizeForecastWind([buildHour("1p")]),
    ).toBeUndefined()
  })
})
