import { describe, expect, test } from "vitest"
import {
  classifyPrecipitationKind,
  describeHighWind,
} from "./forecastHazards.ts"

const HOUR = { startMs: 0, temperature: 40 }

describe("classifyPrecipitationKind", () => {
  test("takes the kind from a condition that names it", () => {
    expect(
      classifyPrecipitationKind({
        hour: { ...HOUR, condition: "snowy-rainy" },
      }),
    ).toBe("sleet")
    expect(
      classifyPrecipitationKind({
        hour: { ...HOUR, condition: "pouring" },
      }),
    ).toBe("rain")
    expect(
      classifyPrecipitationKind({
        hour: { ...HOUR, condition: "lightning-rainy" },
      }),
    ).toBe("storm")
    expect(
      classifyPrecipitationKind({
        hour: {
          ...HOUR,
          condition: "lightning",
          precipitationProbability: 50,
        },
        temperatureUnit: "°F",
      }),
    ).toBe("storm")
    expect(
      classifyPrecipitationKind({
        hour: { ...HOUR, condition: "hail" },
      }),
    ).toBe("hail")
  })

  test("guesses from the temperature when a wet hour's condition is silent", () => {
    expect(
      classifyPrecipitationKind({
        hour: {
          ...HOUR,
          temperature: 31,
          condition: "windy",
          precipitationProbability: 60,
        },
        temperatureUnit: "°F",
      }),
    ).toBe("snow")
    expect(
      classifyPrecipitationKind({
        hour: {
          ...HOUR,
          temperature: 2,
          condition: "cloudy",
          precipitationProbability: 60,
        },
        temperatureUnit: "°C",
      }),
    ).toBe("rain")
  })

  test("stays unknown without a unit to guess with, or a dry hour", () => {
    expect(
      classifyPrecipitationKind({
        hour: {
          ...HOUR,
          condition: "cloudy",
          precipitationProbability: 60,
        },
      }),
    ).toBeUndefined()
    expect(
      classifyPrecipitationKind({
        hour: { ...HOUR, condition: "sunny" },
        temperatureUnit: "°F",
      }),
    ).toBeUndefined()
    expect(
      classifyPrecipitationKind({
        hour: {
          ...HOUR,
          temperature: 10,
          condition: "exceptional",
          precipitationProbability: 0,
        },
        temperatureUnit: "°F",
      }),
    ).toBeUndefined()
  })
})

describe("describeHighWind", () => {
  test("reports a gust at or above 40 mph as gusts", () => {
    expect(
      describeHighWind({
        hour: {
          ...HOUR,
          windSpeed: 22,
          windGustSpeed: 44.6,
        },
        windSpeedUnit: "mph",
      }),
    ).toEqual({
      highWindSpeed: 44.6,
      highWindText: "Gusts 45 mph",
    })
  })

  test("reports sustained wind when it is the stronger number", () => {
    expect(
      describeHighWind({
        hour: { ...HOUR, windSpeed: 70 },
        windSpeedUnit: "km/h",
      }),
    ).toEqual({
      highWindSpeed: 70,
      highWindText: "Wind 70 km/h",
    })
  })

  test.each([
    { windSpeedUnit: "mph", windSpeed: 40 },
    { windSpeedUnit: "km/h", windSpeed: 64.37376 },
    { windSpeedUnit: "m/s", windSpeed: 17.8816 },
    { windSpeedUnit: "kn", windSpeed: 34.75904967602592 },
    {
      windSpeedUnit: "ft/s",
      windSpeed: 58.666666666666664,
    },
  ] as const)("counts exactly 40 mph as high in $windSpeedUnit, and a hair less as calm", ({
    windSpeed,
    windSpeedUnit,
  }) => {
    expect(
      describeHighWind({
        hour: { ...HOUR, windSpeed },
        windSpeedUnit,
      }),
    ).toEqual({
      highWindSpeed: windSpeed,
      highWindText: `Wind ${Math.round(windSpeed)} ${windSpeedUnit}`,
    })
    expect(
      describeHighWind({
        hour: { ...HOUR, windSpeed: windSpeed - 0.01 },
        windSpeedUnit,
      }),
    ).toBeUndefined()
  })

  test("stays quiet below the threshold or without a unit", () => {
    expect(
      describeHighWind({
        hour: { ...HOUR, windGustSpeed: 39.4 },
        windSpeedUnit: "mph",
      }),
    ).toBeUndefined()
    expect(
      describeHighWind({
        hour: { ...HOUR, windGustSpeed: 60 },
      }),
    ).toBeUndefined()
  })
})
