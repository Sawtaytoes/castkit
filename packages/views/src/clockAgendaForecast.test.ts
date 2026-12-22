import { describe, expect, test } from "vitest"
import {
  type ClockAgendaForecastHour,
  estimateChanceLabelWidth,
  fitForecastCallout,
  type PrecipitationKind,
  selectForecastLabelIndices,
  summarizeForecastPrecipitation,
  summarizeForecastWind,
} from "./clockAgendaForecast.ts"

const buildHour = ({
  hourText,
  ...extra
}: Partial<ClockAgendaForecastHour> & {
  hourText: string
}) => ({
  hourText,
  temperature: 30,
  temperatureText: "30°",
  ...extra,
})

/** One wet hour per kind and chance, in order. */
const buildWetHours = (
  wetHours: readonly (readonly [
    PrecipitationKind,
    number,
  ])[],
) =>
  wetHours.map(
    (
      [precipitationKind, precipitationProbability],
      index,
    ) =>
      buildHour({
        hourText: `${index + 1}a`,
        precipitationKind,
        precipitationProbability,
      }),
  )

describe("summarizeForecastPrecipitation", () => {
  test("names one kind, its peak chance, and the peak hour", () => {
    expect(
      summarizeForecastPrecipitation([
        buildHour({
          hourText: "1a",
          precipitationProbability: 10,
        }),
        buildHour({
          hourText: "2a",
          precipitationProbability: 40,
          precipitationKind: "rain",
        }),
        buildHour({
          hourText: "3a",
          precipitationProbability: 90,
          precipitationKind: "rain",
        }),
      ]),
    ).toEqual({
      text: "Rain 90%",
      shortText: "Rain 90%",
      hourText: "3a",
      markCondition: "rainy",
    })
  })

  test("names a changeover by its first and last kinds", () => {
    expect(
      summarizeForecastPrecipitation([
        buildHour({
          hourText: "1a",
          precipitationProbability: 50,
          precipitationKind: "rain",
        }),
        buildHour({
          hourText: "2a",
          precipitationProbability: 60,
          precipitationKind: "sleet",
        }),
        buildHour({
          hourText: "3a",
          precipitationProbability: 80,
          precipitationKind: "snow",
        }),
      ])?.text,
    ).toBe("Rain to snow 80%")
  })

  test("a changeover ends in the kind the last wet hour has", () => {
    expect(
      summarizeForecastPrecipitation(
        buildWetHours([
          ["rain", 50],
          ["snow", 70],
          ["sleet", 60],
          ["snow", 80],
        ]),
      ),
    ).toEqual({
      text: "Rain to snow 80%",
      shortText: "Snow 80%",
      hourText: "4a",
      markCondition: "snowy",
    })
  })

  test("a mix that ends where it began names both kinds, not a change", () => {
    expect(
      summarizeForecastPrecipitation(
        buildWetHours([
          ["rain", 50],
          ["snow", 60],
          ["rain", 80],
        ]),
      )?.text,
    ).toBe("Rain and snow 80%")
    // The peak's kind is the one worth naming beside the first.
    expect(
      summarizeForecastPrecipitation(
        buildWetHours([
          ["rain", 50],
          ["sleet", 60],
          ["snow", 90],
          ["rain", 40],
        ]),
      )?.text,
    ).toBe("Rain and snow 90%")
  })

  test("says Precip under a plain cloud when no hour knows its kind, and nothing below 20%", () => {
    expect(
      summarizeForecastPrecipitation([
        buildHour({
          hourText: "1a",
          precipitationProbability: 30,
        }),
      ]),
    ).toEqual({
      text: "Precip 30%",
      shortText: "Precip 30%",
      hourText: "1a",
      markCondition: "cloudy",
    })
    expect(
      summarizeForecastPrecipitation([
        buildHour({
          hourText: "1a",
          precipitationProbability: 19,
        }),
      ]),
    ).toBeUndefined()
  })
})

describe("summarizeForecastWind", () => {
  test("picks the strongest high-wind hour", () => {
    expect(
      summarizeForecastWind([
        buildHour({
          hourText: "1p",
          highWindSpeed: 41,
          highWindText: "Gusts 41 mph",
        }),
        buildHour({
          hourText: "2p",
          highWindSpeed: 52,
          highWindText: "Gusts 52 mph",
        }),
        buildHour({ hourText: "3p" }),
      ]),
    ).toEqual({
      text: "Gusts 52 mph",
      shortText: "52 mph",
      hourText: "2p",
    })
  })

  test("skips an hour that has a speed but no label", () => {
    expect(
      summarizeForecastWind([
        buildHour({ hourText: "1p", highWindSpeed: 55 }),
        buildHour({
          hourText: "2p",
          highWindSpeed: 45,
          highWindText: "Gusts 45 mph",
        }),
      ]),
    ).toEqual({
      text: "Gusts 45 mph",
      shortText: "45 mph",
      hourText: "2p",
    })
  })

  test("returns nothing when no hour reaches the threshold", () => {
    expect(
      summarizeForecastWind([
        buildHour({ hourText: "1p" }),
      ]),
    ).toBeUndefined()
  })
})

describe("fitForecastCallout", () => {
  const callout = {
    text: "Rain to snow 100%",
    shortText: "Snow 100%",
    hourText: "7p",
    baseFontSize: 20,
    minimumFontSize: 15,
  }

  test("keeps the hour only while everything fits at full size", () => {
    expect(
      fitForecastCallout({
        ...callout,
        availableWidth: 300,
      }),
    ).toEqual({
      text: "Rain to snow 100%",
      hourText: "7p",
      fontSize: 20,
      letterSpacing: 0,
    })
    // The four-gray 800x480 desk panel's own column.
    expect(
      fitForecastCallout({
        ...callout,
        availableWidth: 197,
      }),
    ).toEqual({
      text: "Rain to snow 100%",
      hourText: undefined,
      fontSize: 20,
      letterSpacing: -0.6,
    })
  })

  test("condenses a wide short line enough to keep its percent sign", () => {
    // The Spectra 6 640x400 column. Satori draws this text 149 px wide at
    // -0.5 px spacing and 140 px at -1.4 px, in a box of 146 px.
    const fitted = fitForecastCallout({
      text: "Storms 100%",
      shortText: "Storms 100%",
      hourText: "7p",
      baseFontSize: 24,
      minimumFontSize: 24,
      availableWidth: 146,
    })
    expect(fitted.text).toBe("Storms 100%")
    expect(fitted.letterSpacing).toBeLessThanOrEqual(-0.9)
  })

  test("names only the peak's kind when the words overflow at the readable floor", () => {
    // The Spectra 6 800x480 column, whose floor is its base size.
    expect(
      fitForecastCallout({
        ...callout,
        baseFontSize: 24,
        minimumFontSize: 24,
        availableWidth: 192,
      }),
    ).toEqual({
      text: "Snow 100%",
      hourText: undefined,
      fontSize: 24,
      letterSpacing: 0,
    })
  })
})

describe("selectForecastLabelIndices", () => {
  test("a full forecast labels every third hour", () => {
    expect(selectForecastLabelIndices(15)).toEqual([
      1, 4, 7, 10, 13,
    ])
  })

  test.each(
    Array.from({ length: 14 }, (_, index) => index + 2),
  )("spaces two to five labels evenly across %i hours", (hourCount) => {
    const indices = selectForecastLabelIndices(hourCount)
    const gaps = indices
      .slice(1)
      .map((stop, index) => stop - (indices[index] ?? 0))

    expect(indices.length).toBeGreaterThanOrEqual(2)
    expect(indices.length).toBeLessThanOrEqual(5)
    expect(new Set(gaps).size).toBe(1)
    expect(indices.at(0)).toBeGreaterThanOrEqual(0)
    expect(indices.at(-1)).toBeLessThan(hourCount)
  })
})

describe("estimateChanceLabelWidth", () => {
  // The width Satori draws each bold label, in em, measured on 2026-12-22.
  test.each(
    [
      { probability: 20, measuredEm: 2.24 },
      { probability: 60, measuredEm: 2.24 },
      { probability: 80, measuredEm: 2.23 },
      { probability: 100, measuredEm: 2.71 },
    ].flatMap((label) =>
      [15, 17, 19, 24].map((fontSize) => ({
        ...label,
        fontSize,
      })),
    ),
  )("covers $probability% at $fontSize px without much to spare", ({
    probability,
    measuredEm,
    fontSize,
  }) => {
    const estimate = estimateChanceLabelWidth({
      probability,
      fontSize,
    })
    expect(estimate).toBeGreaterThanOrEqual(
      measuredEm * fontSize,
    )
    expect(estimate).toBeLessThan(measuredEm * fontSize + 3)
  })
})
