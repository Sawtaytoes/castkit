/** @jsxRuntime automatic @jsxImportSource react */
import {
  buildSmoothAreaPath,
  buildSmoothLinePath,
  type ChartPoint,
  type ClockAgendaForecastHour,
  estimateChanceLabelWidth,
  PRECIPITATION_KIND_MARK,
  RAIN_CHANCE_SHOWN_FROM,
  selectForecastLabelIndices,
} from "./clockAgendaForecast.ts"
import { getToneRoles } from "./toneRoles.ts"
import type { ViewColorMode } from "./viewProps.ts"
import { WeatherMark } from "./WeatherMark.tsx"

/** Clear space between the curve and the label over it, in px. */
const TEMPERATURE_LABEL_GAP = 8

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
    peakRainProbability >= RAIN_CHANCE_SHOWN_FROM

  const bottomAxisHeight = hourFontSize + 8
  const rainTrackHeight = hasRain
    ? Math.round(height * 0.27)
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
  const chartPoints: readonly ChartPoint[] = hours.map(
    (hour, index) => ({
      coordinateX: horizontalPlotInset + index * stepX,
      coordinateY:
        curveTopY +
        (1 -
          (hour.temperature - minimumTemp) /
            temperatureSpan) *
          curveSpanY,
    }),
  )
  const labeledIndices = selectForecastLabelIndices(
    hours.length,
  )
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
  const labelStopSpacing =
    labeledIndices.length > 1
      ? stepX *
        ((labeledIndices[1] ?? 0) -
          (labeledIndices[0] ?? 0))
      : width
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

  // On a steep curve a centered label would sit on the line, so it slides
  // toward the side where the curve falls away. In a dip the curve rises on
  // both sides, and the label lifts clear of it instead.
  const getTemperatureLabelOffset = (index: number) => {
    const point = chartPoints[index]
    const labelHalfWidth =
      ((hours[index]?.temperatureText.length ?? 0) *
        temperatureFontSize *
        0.6) /
      2
    const getOverlap = (
      neighbor: ChartPoint | undefined,
    ) => {
      const rise =
        point && neighbor
          ? (point.coordinateY - neighbor.coordinateY) /
            Math.max(1, stepX)
          : 0
      return {
        rise,
        slide:
          rise > 0
            ? Math.max(
                0,
                labelHalfWidth -
                  TEMPERATURE_LABEL_GAP / rise,
              )
            : 0,
      }
    }
    const before = getOverlap(chartPoints[index - 1])
    const after = getOverlap(chartPoints[index + 1])
    return before.slide > 0 && after.slide > 0
      ? {
          slide: 0,
          lift:
            Math.max(before.rise, after.rise) *
              labelHalfWidth -
            TEMPERATURE_LABEL_GAP,
        }
      : { slide: before.slide - after.slide, lift: 0 }
  }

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
          d={buildSmoothLinePath(chartPoints)}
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
        const temperatureOffset = isLabelKeptOffCurve
          ? getTemperatureLabelOffset(index)
          : { slide: 0, lift: 0 }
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
                left:
                  point.coordinateX -
                  labelBoxWidth / 2 +
                  temperatureOffset.slide,
                top: Math.max(
                  0,
                  point.coordinateY -
                    temperatureFontSize -
                    TEMPERATURE_LABEL_GAP -
                    temperatureOffset.lift,
                ),
                width: labelBoxWidth,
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
