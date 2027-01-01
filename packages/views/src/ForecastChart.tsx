/** @jsxRuntime automatic @jsxImportSource react */
import {
  buildSmoothAreaPath,
  buildSmoothLinePath,
  type ChartPoint,
  type ClockAgendaForecastHour,
  estimateChanceLabelWidth,
  getCurveTopBetween,
  PRECIPITATION_KIND_MARK,
  RAIN_CHANCE_SHOWN_FROM,
  selectForecastLabelIndices,
} from "./clockAgendaForecast.ts"
import { getToneRoles } from "./toneRoles.ts"
import type { ViewColorMode } from "./viewProps.ts"
import { estimateBoldTextWidthEm } from "./viewStyles.ts"
import { WeatherMark } from "./WeatherMark.tsx"

/** Clear space between the curve and the label over it, in px. */
const TEMPERATURE_LABEL_GAP = 8

/**
 * Least space between a label and the middle of the line beside it, in px:
 * half of the line's own thickness, and 2 px of paper.
 */
const CURVE_CLEARANCE = 4

/** The part of a chart's height the precipitation bars take. */
const RAIN_TRACK_SHARE = 0.27

/** The least height, in px, in which a curve still shows warmer from colder. */
const MINIMUM_CURVE_SPAN = 24

/**
 * The shortest chart whose curve stays clear of the labels over and under it,
 * for a layout that chooses the chart's height.
 */
export const getMinimumForecastChartHeight = ({
  temperatureFontSize,
  chanceFontSize,
  hourFontSize,
  isPrecipitationShown,
}: {
  temperatureFontSize: number
  chanceFontSize: number
  hourFontSize: number
  isPrecipitationShown: boolean
}) => {
  const heightWithoutBars =
    temperatureFontSize +
    10 +
    MINIMUM_CURVE_SPAN +
    12 +
    hourFontSize +
    8
  return isPrecipitationShown
    ? Math.ceil(
        (heightWithoutBars + chanceFontSize + 8) /
          (1 - RAIN_TRACK_SHARE),
      )
    : heightWithoutBars
}

/**
 * The hourly forecast: a temperature curve, with bars for the chance of
 * precipitation under it when an hour reaches `RAIN_CHANCE_SHOWN_FROM`. It
 * fills the box it is given, so each Clock (Agenda) layout sizes it.
 */
export const ForecastChart = ({
  width,
  height,
  colorMode,
  hours,
  temperatureFontSize,
  chanceFontSize,
  hourFontSize,
  isPrecipitationShown = true,
  isLabelKeptOffCurve = false,
}: {
  width: number
  height: number
  colorMode: ViewColorMode
  /** At least two hours, already limited to `MAX_FORECAST_CHART_HOURS`. */
  hours: readonly ClockAgendaForecastHour[]
  temperatureFontSize: number
  chanceFontSize: number
  hourFontSize: number
  /** False on a panel too short for the bars under the curve. */
  isPrecipitationShown?: boolean
  /** Set by a layout tall enough for the curve to run steep. */
  isLabelKeptOffCurve?: boolean
}) => {
  const tones = getToneRoles({ colorMode })
  const isSixteenGray = colorMode === "grayscale"
  const isFourGray = colorMode === "grayscale4"
  const isMonochrome = colorMode === "monochrome"
  const isOutlinedBars =
    isMonochrome || colorMode === "spectra6"
  const subtleRule = tones.rule ?? tones.ink
  const areaFill = isSixteenGray ? "#DDDDDD" : "none"
  const barFill = isSixteenGray
    ? "#CCCCCC"
    : isFourGray
      ? "#909090"
      : "none"

  const peakRainProbability = hours.reduce(
    (highest, hour) =>
      Math.max(highest, hour.precipitationProbability ?? 0),
    0,
  )
  const hasRain =
    isPrecipitationShown &&
    peakRainProbability >= RAIN_CHANCE_SHOWN_FROM

  const bottomAxisHeight = hourFontSize + 8
  const rainTrackHeight = hasRain
    ? Math.round(height * RAIN_TRACK_SHARE)
    : 0
  const trackGapHeight = hasRain ? chanceFontSize + 8 : 0
  const rainBaselineY = height - bottomAxisHeight
  const tempBaselineY =
    rainBaselineY - rainTrackHeight - trackGapHeight
  const curveTopY = temperatureFontSize + 10
  const curveBottomY = Math.max(
    curveTopY + 14,
    tempBaselineY - 12,
  )
  const curveSpanY = Math.max(14, curveBottomY - curveTopY)

  const plottedTemperatures = hours.map(
    (hour) => hour.temperature,
  )
  const minimumTemp = Math.min(...plottedTemperatures)
  const maximumTemp = Math.max(...plottedTemperatures)
  const temperatureSpan = Math.max(
    2,
    maximumTemp - minimumTemp,
  )
  const horizontalPlotInset = Math.round(width * 0.055)
  const plotWidth = Math.max(
    1,
    width - horizontalPlotInset * 2,
  )
  const stepX =
    hours.length > 1 ? plotWidth / (hours.length - 1) : 0
  const buildChartPoints = (
    spanY: number,
  ): readonly ChartPoint[] =>
    hours.map((hour, index) => ({
      coordinateX: horizontalPlotInset + index * stepX,
      coordinateY:
        curveTopY +
        (1 -
          (hour.temperature - minimumTemp) /
            temperatureSpan) *
          spanY,
    }))
  const fullHeightPoints = buildChartPoints(curveSpanY)
  const labeledIndices = selectForecastLabelIndices(
    hours.length,
  )
  const getTemperatureLabelWidth = (
    hour: ClockAgendaForecastHour | undefined,
  ) =>
    Math.ceil(
      estimateBoldTextWidthEm(hour?.temperatureText ?? "") *
        temperatureFontSize,
    )
  // The space from one labeled hour to the next.
  const labelStopSpacing =
    labeledIndices.length > 1
      ? stepX *
        ((labeledIndices[1] ?? 0) -
          (labeledIndices[0] ?? 0))
      : width
  const widestTemperatureLabel = Math.max(
    0,
    ...labeledIndices.map((index) =>
      getTemperatureLabelWidth(hours[index]),
    ),
  )
  // A wide first or last label moves in from the chart's edge, toward the next.
  const edgeLabelShift = Math.max(
    0,
    widestTemperatureLabel / 2 - horizontalPlotInset,
  )
  const freeSpaceBetweenLabels = Math.max(
    0,
    labelStopSpacing -
      widestTemperatureLabel -
      edgeLabelShift -
      4,
  )
  // How far a label wants to slide, to the right when positive. On a steep
  // curve a centered label would sit on the line, so it slides toward the side
  // where the curve falls away. In a dip the curve rises on both sides, so the
  // label stays over its dot.
  const getWantedSlide = ({
    points,
    index,
  }: {
    points: readonly ChartPoint[]
    index: number
  }) => {
    const getSlideAwayFrom = (neighborIndex: number) => {
      const point = points[index]
      const neighbor = points[neighborIndex]
      const rise =
        point && neighbor
          ? (point.coordinateY - neighbor.coordinateY) /
            Math.max(1, stepX)
          : 0
      return rise > 0
        ? Math.max(
            0,
            getTemperatureLabelWidth(hours[index]) / 2 +
              CURVE_CLEARANCE -
              (TEMPERATURE_LABEL_GAP - CURVE_CLEARANCE) /
                rise,
          )
        : 0
    }
    const slideRight = getSlideAwayFrom(index - 1)
    const slideLeft = getSlideAwayFrom(index + 1)
    return slideRight > 0 && slideLeft > 0
      ? 0
      : slideRight - slideLeft
  }
  // A label stops at the chart's edge and before the next label. Two labels
  // that slide toward each other each get half the space between them. A label
  // with the line still under it then rises until it is over the highest part
  // of that line, so nothing covers the line.
  const placeLabelOverDot = ({
    points,
    index,
  }: {
    points: readonly ChartPoint[]
    index: number
  }) => {
    const point = points[index]
    if (!point) {
      return { center: 0, top: 0 }
    }
    const labelHalfWidth =
      getTemperatureLabelWidth(hours[index]) / 2
    const reach = labelHalfWidth + CURVE_CLEARANCE
    const wantedSlide = getWantedSlide({ points, index })
    const direction = Math.sign(wantedSlide)
    const neighborIndex =
      labeledIndices[
        labeledIndices.indexOf(index) + direction
      ]
    const isNeighborSlidingCloser =
      neighborIndex !== undefined &&
      getWantedSlide({ points, index: neighborIndex }) *
        direction <
        0
    const longestSlide = Math.min(
      Math.abs(wantedSlide),
      isNeighborSlidingCloser
        ? freeSpaceBetweenLabels / 2
        : freeSpaceBetweenLabels,
    )
    const getPlaceAfterSlide = (slide: number) => {
      const center = Math.max(
        labelHalfWidth,
        Math.min(
          width - labelHalfWidth,
          point.coordinateX + direction * slide,
        ),
      )
      const curveTop = getCurveTopBetween({
        points,
        left: center - reach,
        right: center + reach,
        isOvershootLimited: isLabelKeptOffCurve,
      })
      return {
        center,
        top:
          Math.min(
            point.coordinateY - TEMPERATURE_LABEL_GAP,
            (curveTop ?? point.coordinateY) -
              CURVE_CLEARANCE,
          ) - temperatureFontSize,
      }
    }
    // The full slide can run into the next slope, so the place closest to the
    // dot's height wins, and the longer slide wins a tie.
    return [0.75, 0.5, 0.25, 0]
      .map((share) =>
        getPlaceAfterSlide(longestSlide * share),
      )
      .reduce(
        (best, place) =>
          place.top > best.top ? place : best,
        getPlaceAfterSlide(longestSlide),
      )
  }
  // Over a deep dip, or beside a cliff, a label clear of the line would be far
  // from its dot. It goes under the dot when the line does not fall on either
  // side, and when the curve can give up the height for it.
  const curveSpanOverLabelsY =
    tempBaselineY -
    TEMPERATURE_LABEL_GAP -
    temperatureFontSize -
    CURVE_CLEARANCE -
    curveTopY
  const getIsLabelUnderDot = (index: number) => {
    const point = fullHeightPoints[index]
    const previous = fullHeightPoints[index - 1]
    const next = fullHeightPoints[index + 1]
    if (!point || !previous || !next) {
      return false
    }
    const labelBottom =
      placeLabelOverDot({ points: fullHeightPoints, index })
        .top + temperatureFontSize
    return (
      previous.coordinateY <= point.coordinateY &&
      next.coordinateY <= point.coordinateY &&
      getTemperatureLabelWidth(hours[index]) / 2 +
        CURVE_CLEARANCE <=
        stepX &&
      point.coordinateY - labelBottom >
        TEMPERATURE_LABEL_GAP + temperatureFontSize
    )
  }
  const labelIndicesUnderDot = new Set(
    isLabelKeptOffCurve &&
      curveSpanOverLabelsY >= MINIMUM_CURVE_SPAN
      ? labeledIndices.filter(getIsLabelUnderDot)
      : [],
  )
  const chartPoints =
    labelIndicesUnderDot.size > 0
      ? buildChartPoints(curveSpanOverLabelsY)
      : fullHeightPoints
  const placeTemperatureLabel = (index: number) => {
    const point = chartPoints[index]
    return point && labelIndicesUnderDot.has(index)
      ? {
          center: point.coordinateX,
          top: point.coordinateY + TEMPERATURE_LABEL_GAP,
        }
      : placeLabelOverDot({ points: chartPoints, index })
  }
  const rainBarWidth = Math.max(
    8,
    Math.min(
      28,
      Math.round(horizontalPlotInset * 1.6),
      Math.round(
        (plotWidth / Math.max(1, hours.length)) * 0.56,
      ),
      Math.round(stepX * 0.56),
    ),
  )
  const labelBoxWidth = 64
  // A chance label carries its kind's mark only when the widest one fits
  // between two stops and beside the chart's edge; a squeezed mark is an
  // unreadable sliver.
  const rainMarkGap = 2
  const markedRainLabelWidth =
    chanceFontSize +
    rainMarkGap +
    Math.max(
      0,
      ...labeledIndices.map((index) =>
        estimateChanceLabelWidth({
          probability:
            hours[index]?.precipitationProbability ?? 0,
          fontSize: chanceFontSize,
        }),
      ),
    )
  // A label at either end may reach a little past the chart, but not into
  // the column beside it or off the panel.
  const closestLabelToEdge = Math.min(
    chartPoints[labeledIndices.at(0) ?? 0]?.coordinateX ??
      0,
    width -
      (chartPoints[labeledIndices.at(-1) ?? 0]
        ?.coordinateX ?? 0),
  )
  const isRainMarkShown =
    markedRainLabelWidth <= labelStopSpacing - 4 &&
    markedRainLabelWidth / 2 <= closestLabelToEdge + 8
  const rainLabelBoxWidth = isRainMarkShown
    ? Math.max(labelBoxWidth, markedRainLabelWidth)
    : labelBoxWidth

  return (
    <div
      style={{
        display: "flex",
        position: "relative",
        width,
        height,
      }}
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
        }}
        aria-hidden="true"
      >
        {isSixteenGray ? (
          <path
            d={buildSmoothAreaPath({
              points: chartPoints,
              baselineY: tempBaselineY,
              isOvershootLimited: isLabelKeptOffCurve,
            })}
            fill={areaFill}
          />
        ) : null}
        <line
          x1={0}
          y1={tempBaselineY}
          x2={width}
          y2={tempBaselineY}
          stroke={subtleRule}
          strokeWidth={2}
        />
        <path
          d={buildSmoothLinePath({
            points: chartPoints,
            isOvershootLimited: isLabelKeptOffCurve,
          })}
          fill="none"
          stroke={tones.ink}
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {labeledIndices.map((index) => {
          const point = chartPoints[index]
          if (!point) {
            return null
          }
          return (
            <circle
              key={`dot-${index}`}
              cx={point.coordinateX}
              cy={point.coordinateY}
              r={5}
              fill={tones.ink}
            />
          )
        })}
        {hasRain ? (
          <g>
            {hours.map((hour, index) => {
              const rainProbability =
                hour.precipitationProbability ?? 0
              const point = chartPoints[index]
              if (
                rainProbability < RAIN_CHANCE_SHOWN_FROM ||
                !point
              ) {
                return null
              }
              const barHeight = Math.max(
                5,
                Math.round(
                  (rainProbability / 100) *
                    (rainTrackHeight - 6),
                ),
              )
              const barX = Math.max(
                0,
                Math.min(
                  width - rainBarWidth,
                  point.coordinateX - rainBarWidth / 2,
                ),
              )
              // Snow reads as an open bar beside filled rain, so a
              // changeover shows in the bars themselves.
              const isSnowBar =
                hour.precipitationKind === "snow"
              const isBarOutlined =
                isOutlinedBars || isSnowBar
              return (
                <rect
                  key={`rain-${hour.hourText}-${point.coordinateX.toFixed(1)}`}
                  x={barX}
                  y={rainBaselineY - barHeight}
                  width={rainBarWidth}
                  height={barHeight}
                  rx={2}
                  fill={isSnowBar ? tones.paper : barFill}
                  stroke={
                    isBarOutlined ? tones.ink : "none"
                  }
                  strokeWidth={isBarOutlined ? 1.5 : 0}
                />
              )
            })}
            <line
              x1={0}
              y1={rainBaselineY}
              x2={width}
              y2={rainBaselineY}
              stroke={subtleRule}
              strokeWidth={2}
            />
          </g>
        ) : null}
      </svg>
      {labeledIndices.map((index) => {
        const hour = hours[index]
        const point = chartPoints[index]
        if (!hour || !point) {
          return null
        }
        const temperatureLabelWidth = isLabelKeptOffCurve
          ? getTemperatureLabelWidth(hour)
          : labelBoxWidth
        const { center, top } = isLabelKeptOffCurve
          ? placeTemperatureLabel(index)
          : {
              center: point.coordinateX,
              top:
                point.coordinateY -
                temperatureFontSize -
                TEMPERATURE_LABEL_GAP,
            }
        const rainProbability =
          hour.precipitationProbability ?? 0
        const hasRainLabel =
          hasRain &&
          rainProbability >= RAIN_CHANCE_SHOWN_FROM
        return (
          <div
            key={`stop-${index}-${hour.hourText}`}
            style={{ display: "flex" }}
          >
            <div
              style={{
                display: "flex",
                fontSize: temperatureFontSize,
                fontWeight: 700,
                lineHeight: 1,
                whiteSpace: "nowrap",
                color: tones.ink,
                position: "absolute",
                left: center - temperatureLabelWidth / 2,
                top: Math.max(0, top),
                width: temperatureLabelWidth,
                justifyContent: "center",
              }}
            >
              {hour.temperatureText}
            </div>
            {hasRainLabel ? (
              <div
                style={{
                  display: "flex",
                  fontSize: chanceFontSize,
                  fontWeight: 700,
                  lineHeight: 1,
                  whiteSpace: "nowrap",
                  color: tones.secondaryText,
                  position: "absolute",
                  left:
                    point.coordinateX -
                    rainLabelBoxWidth / 2,
                  top: tempBaselineY + 4,
                  width: rainLabelBoxWidth,
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                {isRainMarkShown &&
                hour.precipitationKind ? (
                  <WeatherMark
                    condition={
                      PRECIPITATION_KIND_MARK[
                        hour.precipitationKind
                      ]
                    }
                    size={chanceFontSize}
                    color={tones.secondaryText}
                    strokeWidth={2.6}
                    marginRight={rainMarkGap}
                  />
                ) : null}
                {`${rainProbability}%`}
              </div>
            ) : null}
            <div
              style={{
                display: "flex",
                fontSize: hourFontSize,
                fontWeight: 700,
                lineHeight: 1,
                whiteSpace: "nowrap",
                color: tones.secondaryText,
                position: "absolute",
                left: point.coordinateX - labelBoxWidth / 2,
                top: rainBaselineY + 6,
                width: labelBoxWidth,
                justifyContent: "center",
              }}
            >
              {hour.hourText}
            </div>
          </div>
        )
      })}
    </div>
  )
}
