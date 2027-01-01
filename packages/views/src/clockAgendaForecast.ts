import type { WeatherConditionCode } from "@castkit/shared/viewData/types"
import {
  AVERAGE_GLYPH_ADVANCE_RATIO,
  fitText,
} from "./viewStyles.ts"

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

/** The most stops that carry a temperature, chance, and hour label. */
const MAX_FORECAST_LABELS = 5

/**
 * Choose up to five stop indices for the temperature, chance, and hour labels.
 * The stops are always the same number of hours apart. Rounding five of them
 * onto a short forecast put some one hour apart, and their labels overlapped.
 */
export const selectForecastLabelIndices = (
  hourCount: number,
) => {
  const hoursPerLabel = Math.max(
    1,
    Math.ceil(hourCount / MAX_FORECAST_LABELS),
  )
  const labelCount = Math.ceil(hourCount / hoursPerLabel)
  // Hours left over after the last stop are split between both ends.
  const firstIndex = Math.floor(
    (hourCount - 1 - (labelCount - 1) * hoursPerLabel) / 2,
  )
  return Array.from(
    { length: labelCount },
    (_, slot) => firstIndex + slot * hoursPerLabel,
  )
}

/** Bold glyph advances in the chance labels, in em, measured in Satori. */
const BOLD_DIGIT_ADVANCE = 0.64
const BOLD_ONE_ADVANCE = 0.45
const BOLD_PERCENT_ADVANCE = 0.98

/**
 * The width of a bold chance label such as "60%". An average per character
 * cannot serve both "100%", which has a narrow 1, and "60%", so each glyph
 * counts for itself.
 */
export const estimateChanceLabelWidth = ({
  probability,
  fontSize,
}: {
  probability: number
  fontSize: number
}) =>
  Math.ceil(
    fontSize *
      Array.from(String(probability)).reduce(
        (total, digit) =>
          total +
          (digit === "1"
            ? BOLD_ONE_ADVANCE
            : BOLD_DIGIT_ADVANCE),
        BOLD_PERCENT_ADVANCE,
      ),
  )

/** One cubic segment of the curve, from one hour to the next. */
type CurveSegment = {
  start: ChartPoint
  controlOne: ChartPoint
  controlTwo: ChartPoint
  end: ChartPoint
}

const getCurveSegments = ({
  points,
  isOvershootLimited,
}: {
  points: readonly ChartPoint[]
  isOvershootLimited: boolean
}): readonly CurveSegment[] =>
  points.slice(0, -1).map((current, index) => {
    const previous =
      points[Math.max(0, index - 1)] ?? current
    const next = points[index + 1] ?? current
    const afterNext =
      points[Math.min(points.length - 1, index + 2)] ?? next
    const limitToSegment = (coordinateY: number) =>
      isOvershootLimited
        ? Math.min(
            Math.max(current.coordinateY, next.coordinateY),
            Math.max(
              Math.min(
                current.coordinateY,
                next.coordinateY,
              ),
              coordinateY,
            ),
          )
        : coordinateY
    return {
      start: current,
      controlOne: {
        coordinateX:
          current.coordinateX +
          (next.coordinateX - previous.coordinateX) / 6,
        coordinateY: limitToSegment(
          current.coordinateY +
            (next.coordinateY - previous.coordinateY) / 6,
        ),
      },
      controlTwo: {
        coordinateX:
          next.coordinateX -
          (afterNext.coordinateX - current.coordinateX) / 6,
        coordinateY: limitToSegment(
          next.coordinateY -
            (afterNext.coordinateY - current.coordinateY) /
              6,
        ),
      },
      end: next,
    }
  })

/**
 * Build a smooth Catmull-Rom cubic Bezier SVG path through plotted chart
 * points. A sharp turn swings past its own point; `isOvershootLimited` holds
 * each segment between its two hours, for a chart tall enough to show it.
 */
export const buildSmoothLinePath = ({
  points,
  isOvershootLimited = false,
}: {
  points: readonly ChartPoint[]
  isOvershootLimited?: boolean
}) => {
  const firstPoint = points[0]
  if (!firstPoint) {
    return ""
  }
  const formatPoint = ({
    coordinateX,
    coordinateY,
  }: ChartPoint) =>
    `${coordinateX.toFixed(1)} ${coordinateY.toFixed(1)}`
  return [`M ${formatPoint(firstPoint)}`]
    .concat(
      getCurveSegments({ points, isOvershootLimited }).map(
        ({ controlOne, controlTwo, end }) =>
          `C ${formatPoint(controlOne)}, ${formatPoint(controlTwo)}, ${formatPoint(end)}`,
      ),
    )
    .join(" ")
}

/** Short steps read along each segment of the curve. */
const CURVE_SAMPLES_PER_SEGMENT = 64

/**
 * The y of the highest point (the smallest y) that the curve reaches between
 * two x positions, or undefined when no part of the curve is between them. A
 * step that crosses an edge counts whole, so a steep curve is never missed.
 */
export const getCurveTopBetween = ({
  points,
  left,
  right,
  isOvershootLimited = false,
}: {
  points: readonly ChartPoint[]
  left: number
  right: number
  isOvershootLimited?: boolean
}) => {
  const heights = getCurveSegments({
    points,
    isOvershootLimited,
  })
    .filter(
      ({ start, end }) =>
        start.coordinateX <= right &&
        end.coordinateX >= left,
    )
    .flatMap(({ start, controlOne, controlTwo, end }) =>
      Array.from(
        { length: CURVE_SAMPLES_PER_SEGMENT + 1 },
        (_, sample) => {
          const progress =
            sample / CURVE_SAMPLES_PER_SEGMENT
          const rest = 1 - progress
          const mix = (axis: keyof ChartPoint) =>
            rest ** 3 * start[axis] +
            3 * rest ** 2 * progress * controlOne[axis] +
            3 * rest * progress ** 2 * controlTwo[axis] +
            progress ** 3 * end[axis]
          return {
            coordinateX: mix("coordinateX"),
            coordinateY: mix("coordinateY"),
          }
        },
      ),
    )
    .flatMap((sample, index, samples) => {
      const previous = samples[index - 1] ?? sample
      return previous.coordinateX <= right &&
        sample.coordinateX >= left
        ? [previous.coordinateY, sample.coordinateY]
        : []
    })
  return heights.length > 0
    ? Math.min(...heights)
    : undefined
}

/** Build a closed SVG area path beneath a smooth temperature curve down to `baselineY`. */
export const buildSmoothAreaPath = ({
  points,
  baselineY,
  isOvershootLimited = false,
}: {
  points: readonly ChartPoint[]
  baselineY: number
  isOvershootLimited?: boolean
}) => {
  const firstPoint = points[0]
  const lastPoint = points.at(-1)
  if (!firstPoint || !lastPoint) {
    return ""
  }
  return `${buildSmoothLinePath({ points, isOvershootLimited })} L ${lastPoint.coordinateX.toFixed(1)} ${baselineY.toFixed(1)} L ${firstPoint.coordinateX.toFixed(1)} ${baselineY.toFixed(1)} Z`
}

/** The word for precipitation when no hour says what kind it is. */
const UNKNOWN_KIND_LABEL = "Precip"

/**
 * "Rain", "Rain to snow" when the hours end in another kind than they began,
 * or "Rain and snow" when they pass through another kind and come back.
 */
const describePrecipitationKinds = ({
  firstKind,
  lastKind,
  visitingKind,
}: {
  firstKind?: PrecipitationKind
  lastKind?: PrecipitationKind
  visitingKind?: PrecipitationKind
}) => {
  if (firstKind === undefined || lastKind === undefined) {
    return UNKNOWN_KIND_LABEL
  }
  const firstWord = PRECIPITATION_KIND_LABEL[firstKind]
  if (firstKind !== lastKind) {
    return `${firstWord} to ${PRECIPITATION_KIND_LABEL[lastKind].toLowerCase()}`
  }
  return visitingKind === undefined
    ? firstWord
    : `${firstWord} and ${PRECIPITATION_KIND_LABEL[visitingKind].toLowerCase()}`
}

/**
 * One line that names what falls in the plotted hours: the kind, the first
 * and last kinds of a changeover ("Rain to snow"), or both kinds of a mix
 * that ends where it began ("Rain and snow"), the highest chance, and the
 * hour it peaks.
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
  const orderedKinds = wetHours.flatMap((hour) =>
    hour.precipitationKind === undefined
      ? []
      : [hour.precipitationKind],
  )
  const firstKind = orderedKinds.at(0)
  const lastKind = orderedKinds.at(-1)
  const peakKind = peakHour.precipitationKind ?? firstKind
  // The kind beside the first one when the hours end where they began: the
  // peak's own kind if it differs, or else the first different one.
  const visitingKind =
    peakKind === firstKind
      ? orderedKinds.find((kind) => kind !== firstKind)
      : peakKind
  const chanceText = `${peakHour.precipitationProbability ?? 0}%`
  return {
    text: `${describePrecipitationKinds({ firstKind, lastKind, visitingKind })} ${chanceText}`,
    // Names only the peak hour's kind, for a column too narrow for `text`.
    shortText: `${peakKind === undefined ? UNKNOWN_KIND_LABEL : PRECIPITATION_KIND_LABEL[peakKind]} ${chanceText}`,
    hourText: peakHour.hourText,
    // A plain cloud when nothing says what falls: rain streaks would claim it.
    markCondition:
      peakKind === undefined
        ? ("cloudy" as const)
        : PRECIPITATION_KIND_MARK[peakKind],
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
      hour.highWindText !== undefined &&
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
        // The number and unit alone; the wind mark beside them says the rest.
        shortText: peakHour.highWindText.slice(
          peakHour.highWindText.indexOf(" ") + 1,
        ),
        hourText: peakHour.hourText,
      }
}

/**
 * The share of a callout's width its text may plan to use. Callouts are bold,
 * and bold glyphs run wider than the average `fitText` assumes, so planning
 * for the full width cuts off the last character.
 */
const CALLOUT_WIDTH_BUDGET = 0.85

/**
 * Choose the most a callout can say on one line without losing a character.
 * The bars already show when the chance peaks, so the hour goes first; then
 * the words condense and shrink to the readable floor; and when even that
 * overflows, `shortText` replaces them, so the number is never cut off.
 */
export const fitForecastCallout = ({
  text,
  shortText,
  hourText,
  availableWidth,
  baseFontSize,
  minimumFontSize,
}: {
  text: string
  shortText: string
  hourText: string
  availableWidth: number
  baseFontSize: number
  minimumFontSize: number
}) => {
  const widthBudget = availableWidth * CALLOUT_WIDTH_BUDGET
  const fitLine = (line: string) => {
    const fitted = fitText({
      baseFontSize,
      minimumFontSize,
      availableWidth: widthBudget,
      text: line,
    })
    const estimatedWidth =
      line.length *
      (fitted.fontSize * AVERAGE_GLYPH_ADVANCE_RATIO +
        fitted.letterSpacing)
    return {
      ...fitted,
      isFullSize:
        fitted.fontSize === baseFontSize &&
        fitted.letterSpacing === 0,
      // `fitText` rounds its spacing, which can add up to a pixel a line.
      isInside: estimatedWidth <= widthBudget + 1,
    }
  }
  const words = fitLine(text)
  const shownText = words.isInside ? text : shortText
  const shownWords = words.isInside
    ? words
    : fitLine(shortText)
  const isHourShown = fitLine(
    `${shownText} · ${hourText}`,
  ).isFullSize
  return {
    text: shownText,
    hourText: isHourShown ? hourText : undefined,
    fontSize: shownWords.fontSize,
    letterSpacing: shownWords.letterSpacing,
  }
}
