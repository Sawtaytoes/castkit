import type { WeatherConditionCode } from "@castkit/shared/viewData/types"

/** One plotted hour in the large Clock (Agenda) forecast graph. */
export type ClockAgendaForecastHour = {
  /** Pre-formatted compact hour label, e.g. "9a", "12p", or "14". */
  hourText: string
  /** Numeric temperature used to place the point vertically. */
  temperature: number
  /** Pre-formatted temperature label, e.g. "39°". */
  temperatureText: string
  /** Chance of precipitation, 0–100, when present. */
  precipitationProbability?: number
  /** What is expected to fall this hour, when the server can tell. */
  precipitationKind?: PrecipitationKind
  /**
   * The hour's stronger of sustained wind and gust, in the weather entity's
   * own unit, present only when it reaches the high-wind threshold.
   */
  highWindSpeed?: number
  /** Pre-formatted high-wind label, e.g. "Gusts 45 mph" or "Wind 42 km/h". */
  highWindText?: string
}

/** What falls in an hour that may be wet. */
export type PrecipitationKind =
  | "rain"
  | "snow"
  | "sleet"
  | "hail"
  | "storm"

/** The word a panel prints for each kind. */
export const PRECIPITATION_KIND_LABEL: Record<
  PrecipitationKind,
  string
> = {
  rain: "Rain",
  snow: "Snow",
  sleet: "Sleet",
  hail: "Hail",
  storm: "Storms",
}

/** The weather mark drawn for each kind. */
export const PRECIPITATION_KIND_MARK: Record<
  PrecipitationKind,
  WeatherConditionCode
> = {
  rain: "rainy",
  snow: "snowy",
  sleet: "snowy-rainy",
  hail: "hail",
  storm: "lightning-rainy",
}

/** Pre-formatted daily + hourly forecast input for the large Clock (Agenda) layout. */
export type ClockAgendaForecast = {
  /** Numeric current temperature used to place the dot on the Low–High range bar. */
  currentTemperature: number
  /** Optional HA weather condition code for the current-weather mark. */
  condition?: WeatherConditionCode
  /** Numeric daily high temperature. */
  highTemperature: number
  /** Numeric daily low temperature. */
  lowTemperature: number
  /** Pre-formatted daily high, e.g. "42°". */
  highText: string
  /** Pre-formatted daily low, e.g. "29°". */
  lowText: string
  /** Upcoming hourly forecast points (up to 15 plotted). */
  hours: readonly ClockAgendaForecastHour[]
}

/** A 2D coordinate inside an SVG plot. */
export type ChartPoint = {
  coordinateX: number
  coordinateY: number
}

/** Minimum content width for the forecast-bearing Clock (Agenda) layout. */
export const FORECAST_MIN_WIDTH = 640

/** Minimum content height for the forecast-bearing Clock (Agenda) layout. */
export const FORECAST_MIN_HEIGHT = 400

/** Rain probability floor (NWS "slight chance" starts at 20%). */
export const RAIN_CHANCE_SHOWN_FROM = 20

/** Maximum hourly points plotted across the curve (next 15 hours). */
export const MAX_FORECAST_CHART_HOURS = 15

const MONTHS_SHORT: Record<string, string> = {
  January: "Jan",
  February: "Feb",
  March: "Mar",
  April: "Apr",
  May: "May",
  June: "Jun",
  July: "Jul",
  August: "Aug",
  September: "Sep",
  October: "Oct",
  November: "Nov",
  December: "Dec",
}

/** Split a formatted long date ("Monday, December 14") into weekday pill + short date. */
export const deriveHeaderDateParts = ({
  date,
  weekdayShort,
  shortDate,
}: {
  date: string
  weekdayShort?: string
  shortDate?: string
}) => {
  if (
    weekdayShort !== undefined ||
    shortDate !== undefined
  ) {
    return {
      weekdayPill: (weekdayShort ?? "").toUpperCase(),
      dateLabel: shortDate ?? date,
    }
  }
  const longDateMatch =
    /^([A-Za-z]+),\s+([A-Za-z]+)\s+(\d+)$/.exec(date.trim())
  if (!longDateMatch) {
    return {
      weekdayPill: "",
      dateLabel: date,
    }
  }
  const weekday = longDateMatch[1] ?? ""
  const month = longDateMatch[2] ?? ""
  const day = longDateMatch[3] ?? ""
  const monthShort =
    MONTHS_SHORT[month] ?? month.slice(0, 3)
  return {
    weekdayPill: weekday.slice(0, 3).toUpperCase(),
    dateLabel: `${monthShort} ${day}`,
  }
}

/** Split a clock string so punctuation (`:` and `a`/`p`/`AM`/`PM`) can render in a secondary tone. */
export const splitClockTimeSegments = (time: string) => {
  const twelveHourMatch =
    /^(\d{1,2})(:)(\d{2})(\s*(?:[ap]|[AP]M))$/.exec(time)
  if (twelveHourMatch) {
    return [
      {
        role: "hour",
        text: twelveHourMatch[1] ?? "",
        isSecondary: false,
      },
      {
        role: "colon",
        text: twelveHourMatch[2] ?? "",
        isSecondary: true,
      },
      {
        role: "minute",
        text: twelveHourMatch[3] ?? "",
        isSecondary: false,
      },
      {
        role: "period",
        text: twelveHourMatch[4] ?? "",
        isSecondary: true,
      },
    ] as const
  }
  const twentyFourHourMatch = /^(\d{1,2})(:)(\d{2})$/.exec(
    time,
  )
  if (twentyFourHourMatch) {
    return [
      {
        role: "hour",
        text: twentyFourHourMatch[1] ?? "",
        isSecondary: false,
      },
      {
        role: "colon",
        text: twentyFourHourMatch[2] ?? "",
        isSecondary: true,
      },
      {
        role: "minute",
        text: twentyFourHourMatch[3] ?? "",
        isSecondary: false,
      },
    ] as const
  }
  return [
    { role: "time", text: time, isSecondary: false },
  ] as const
}

/** Choose up to five cleanly spaced stop indices for temperature and hour labels. */
export const selectForecastLabelIndices = (
  hourCount: number,
) => {
  if (hourCount >= 14) {
    return [1, 4, 7, 10, 13] as const
  }
  if (hourCount <= 5) {
    return Array.from(
      { length: hourCount },
      (_, index) => index,
    )
  }
  const maxIndex = hourCount - 1
  return Array.from({ length: 5 }, (_, slot) =>
    Math.round((slot / 4) * maxIndex),
  )
}

/** Build a smooth Catmull-Rom cubic Bezier SVG path through plotted chart points. */
export const buildSmoothLinePath = (
  points: readonly ChartPoint[],
) => {
  if (points.length === 0) {
    return ""
  }
  const firstPoint = points[0]
  if (!firstPoint) {
    return ""
  }
  if (points.length === 1) {
    return `M ${firstPoint.coordinateX.toFixed(1)} ${firstPoint.coordinateY.toFixed(1)}`
  }
  const segments = points
    .slice(0, -1)
    .map((current, index) => {
      const previous =
        points[Math.max(0, index - 1)] ?? current
      const next = points[index + 1] ?? current
      const afterNext =
        points[Math.min(points.length - 1, index + 2)] ??
        next
      const controlOneX =
        current.coordinateX +
        (next.coordinateX - previous.coordinateX) / 6
      const controlOneY =
        current.coordinateY +
        (next.coordinateY - previous.coordinateY) / 6
      const controlTwoX =
        next.coordinateX -
        (afterNext.coordinateX - current.coordinateX) / 6
      const controlTwoY =
        next.coordinateY -
        (afterNext.coordinateY - current.coordinateY) / 6
      return `C ${controlOneX.toFixed(1)} ${controlOneY.toFixed(1)}, ${controlTwoX.toFixed(1)} ${controlTwoY.toFixed(1)}, ${next.coordinateX.toFixed(1)} ${next.coordinateY.toFixed(1)}`
    })
  return `M ${firstPoint.coordinateX.toFixed(1)} ${firstPoint.coordinateY.toFixed(1)} ${segments.join(" ")}`
}

/** Build a closed SVG area path beneath a smooth temperature curve down to `baselineY`. */
export const buildSmoothAreaPath = ({
  points,
  baselineY,
}: {
  points: readonly ChartPoint[]
  baselineY: number
}) => {
  const firstPoint = points[0]
  const lastPoint = points.at(-1)
  if (!firstPoint || !lastPoint) {
    return ""
  }
  return `${buildSmoothLinePath(points)} L ${lastPoint.coordinateX.toFixed(1)} ${baselineY.toFixed(1)} L ${firstPoint.coordinateX.toFixed(1)} ${baselineY.toFixed(1)} Z`
}

/**
 * One line that names what falls in the plotted hours: the kind, or the first
 * and last kinds of a changeover ("Rain to snow"), the highest chance, and
 * the hour it peaks.
 * Undefined when no plotted hour reaches `RAIN_CHANCE_SHOWN_FROM`.
 */
export const summarizeForecastPrecipitation = (
  hours: readonly ClockAgendaForecastHour[],
) => {
  const wetHours = hours.filter(
    (hour) =>
      (hour.precipitationProbability ?? 0) >=
      RAIN_CHANCE_SHOWN_FROM,
  )
  const peakHour = wetHours.reduce<
    ClockAgendaForecastHour | undefined
  >(
    (highest, hour) =>
      highest === undefined ||
      (hour.precipitationProbability ?? 0) >
        (highest.precipitationProbability ?? 0)
        ? hour
        : highest,
    undefined,
  )
  if (peakHour === undefined) {
    return undefined
  }
  const kinds = wetHours.reduce<
    readonly PrecipitationKind[]
  >(
    (seen, hour) =>
      hour.precipitationKind === undefined ||
      seen.includes(hour.precipitationKind)
        ? seen
        : seen.concat(hour.precipitationKind),
    [],
  )
  const kindWords = kinds.map(
    (kind) => PRECIPITATION_KIND_LABEL[kind],
  )
  // A changeover names where it starts and ends ("Rain to snow"); the bars
  // and the marks over them show the hours in between.
  const firstWord = kindWords.at(0)
  const lastWord = kindWords.at(-1)
  const label =
    firstWord === undefined || lastWord === undefined
      ? "Precip"
      : kindWords.length === 1
        ? firstWord
        : `${firstWord} to ${lastWord.toLowerCase()}`
  return {
    text: `${label} ${peakHour.precipitationProbability ?? 0}%`,
    hourText: peakHour.hourText,
    markCondition:
      PRECIPITATION_KIND_MARK[
        peakHour.precipitationKind ?? kinds[0] ?? "rain"
      ],
  }
}

/**
 * The strongest high-wind hour in the plotted hours, or undefined when none
 * reaches the threshold (the server sets `highWindSpeed` only past it).
 */
export const summarizeForecastWind = (
  hours: readonly ClockAgendaForecastHour[],
) => {
  const peakHour = hours.reduce<
    ClockAgendaForecastHour | undefined
  >(
    (strongest, hour) =>
      hour.highWindSpeed !== undefined &&
      (strongest === undefined ||
        hour.highWindSpeed > (strongest.highWindSpeed ?? 0))
        ? hour
        : strongest,
    undefined,
  )
  return peakHour?.highWindText === undefined
    ? undefined
    : {
        text: peakHour.highWindText,
        hourText: peakHour.hourText,
      }
}
