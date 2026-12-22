import type {
  WeatherConditionCode,
  WeatherHourlyForecast,
  WeatherTemperatureUnit,
  WeatherWindSpeedUnit,
} from "@castkit/shared/viewData/types"
import type { PrecipitationKind } from "@castkit/views/ClockAgendaView"

/**
 * Hazard facts for one forecast hour: what falls, and whether the wind is
 * high. Home Assistant hands CastKit raw forecast rows; deciding what they
 * mean for a panel is CastKit's job, so this lives on the server and the view
 * receives finished words.
 */

/**
 * The wind, sustained or gusting, that a panel calls out. The owner asked for
 * "high winds (40mph)"; it is also the National Weather Service's sustained
 * floor for a High Wind Warning.
 */
export const HIGH_WIND_MPH = 40

const METERS_PER_MILE = 1609.344
const METERS_PER_NAUTICAL_MILE = 1852
const FEET_PER_MILE = 5280
const SECONDS_PER_HOUR = 3600

/**
 * `HIGH_WIND_MPH` in each unit Home Assistant reports. The threshold is
 * converted, never the reading, so a wind of exactly 40 mph counts in every
 * unit instead of rounding to just under it.
 */
const HIGH_WIND_BY_UNIT: Record<
  WeatherWindSpeedUnit,
  number
> = {
  mph: HIGH_WIND_MPH,
  "km/h": (HIGH_WIND_MPH * METERS_PER_MILE) / 1000,
  "m/s":
    (HIGH_WIND_MPH * METERS_PER_MILE) / SECONDS_PER_HOUR,
  kn:
    (HIGH_WIND_MPH * METERS_PER_MILE) /
    METERS_PER_NAUTICAL_MILE,
  "ft/s":
    (HIGH_WIND_MPH * FEET_PER_MILE) / SECONDS_PER_HOUR,
}

/** Conditions that already say what falls. */
const PRECIPITATION_KIND_BY_CONDITION: Partial<
  Record<WeatherConditionCode, PrecipitationKind>
> = {
  rainy: "rain",
  pouring: "rain",
  snowy: "snow",
  "snowy-rainy": "sleet",
  hail: "hail",
  // Dry lightning has no chance of precipitation, so no panel draws it.
  lightning: "storm",
  "lightning-rainy": "storm",
}

/** At or below freezing, a wet hour whose condition is silent is snow. */
const FREEZING_BY_UNIT: Record<
  WeatherTemperatureUnit,
  number
> = {
  "°F": 32,
  "°C": 0,
}

/**
 * What falls this hour. The condition decides when it names precipitation.
 * A forecast often labels a wet hour "windy" or "cloudy" instead, so a
 * chance of precipitation with a silent condition falls back to the
 * temperature: freezing or below is snow, above is rain. Without a known
 * temperature unit that guess is impossible, and the kind stays unknown.
 */
export const classifyPrecipitationKind = ({
  hour,
  temperatureUnit,
}: {
  hour: WeatherHourlyForecast
  temperatureUnit?: WeatherTemperatureUnit
}) => {
  const conditionKind = hour.condition
    ? PRECIPITATION_KIND_BY_CONDITION[hour.condition]
    : undefined
  if (conditionKind) {
    return conditionKind
  }
  if (
    (hour.precipitationProbability ?? 0) <= 0 ||
    temperatureUnit === undefined
  ) {
    return undefined
  }
  return hour.temperature <=
    FREEZING_BY_UNIT[temperatureUnit]
    ? "snow"
    : "rain"
}

/**
 * The hour's high wind, or undefined below `HIGH_WIND_MPH` or without a
 * known unit. Reports the stronger of the sustained wind and the gust, in
 * the entity's own unit, and says which one it is.
 */
export const describeHighWind = ({
  hour,
  windSpeedUnit,
}: {
  hour: WeatherHourlyForecast
  windSpeedUnit?: WeatherWindSpeedUnit
}) => {
  if (windSpeedUnit === undefined) {
    return undefined
  }
  const sustained = hour.windSpeed ?? 0
  const gust = hour.windGustSpeed ?? 0
  const strongest = Math.max(sustained, gust)
  if (strongest < HIGH_WIND_BY_UNIT[windSpeedUnit]) {
    return undefined
  }
  const isGust = gust > sustained
  return {
    highWindSpeed: strongest,
    highWindText: `${isGust ? "Gusts" : "Wind"} ${Math.round(strongest)} ${windSpeedUnit}`,
  }
}
