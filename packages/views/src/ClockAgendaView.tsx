/** @jsxRuntime automatic @jsxImportSource react */
import { WEATHER_MARK_SHAPES } from "@castkit/shared/viewData/weatherMarks"
import type { CSSProperties } from "react"
import {
  buildSmoothAreaPath,
  buildSmoothLinePath,
  type ChartPoint,
  type ClockAgendaForecast,
  deriveHeaderDateParts,
  estimateChanceLabelWidth,
  FORECAST_MIN_HEIGHT,
  FORECAST_MIN_WIDTH,
  fitForecastCallout,
  MAX_FORECAST_CHART_HOURS,
  PRECIPITATION_KIND_MARK,
  RAIN_CHANCE_SHOWN_FROM,
  selectForecastLabelIndices,
  splitClockTimeSegments,
  summarizeForecastPrecipitation,
  summarizeForecastWind,
} from "./clockAgendaForecast.ts"
import { getToneRoles } from "./toneRoles.ts"
import type { PanelViewProps } from "./viewProps.ts"
import {
  buildPanelRootStyle,
  countRowsThatFit,
  fitText,
  READABLE_FONT_FLOOR_PX,
} from "./viewStyles.ts"

/**
 * A clock view that surfaces the day's upcoming calendar events, so an
 * imminent appointment shows itself on the panel alongside the time, date, and
 * weather. It builds on `ClockWeatherView`: the big time is the anchor, then
 * date + weather, then an agenda block. When there are no events the view
 * renders *identically* to `ClockWeatherView` — time + date (+ weather) — so a
 * device parked on this view on a free day just
 * looks like the weather clock, and it is safe as an always-available option.
 *
 * The compact pHAT (≤200px tall) is switched to this view *because* an event
 * is imminent, so it shrinks the time to move it up and stacks a few tight
 * event rows under a compact date/temp row. The large Impression gives the
 * date and weather their own rows, then up to a handful of event rows in a
 * centered block whose rows all start at its left edge. There is no "Today"
 * heading: the owner called it noise, and the block's own treatment (a rule
 * box, and a band or an ink bar on the next event) says "agenda" without a
 * word. Every string
 * (time, date, weather, and each event's `timeText`) arrives pre-formatted so
 * the view stays a pure function of its props; all text is bold to survive
 * 1-bit dithering. Inline styles + flexbox only (Satori-safe).
 *
 * The view draws only the event rows that FINISH on the panel. It is handed
 * more events than it can show, tightens its own vertical rhythm to buy room
 * for as many as possible, measures what is left, and drops the rest — the
 * least imminent ones, which arrive on a later repaint once the earlier ones
 * have started and fallen off the list.
 */
export type ClockAgendaEvent = {
  /** Pre-formatted by the server, e.g. "2:30p" or "All day". */
  timeText: string
  summary: string
}

export type ClockAgendaViewProps = PanelViewProps & {
  time: string
  date: string
  /** Optional 3-letter uppercase weekday for the header pill (e.g. "MON"). */
  weekdayShort?: string
  /** Optional short date label beside the weekday pill (e.g. "Dec 14"). */
  shortDate?: string
  temperatureText?: string
  conditionText?: string
  /** Optional daily + hourly forecast rendered on large panels (>= 640x400). */
  forecast?: ClockAgendaForecast
  /** Upcoming events, already sorted and sliced to the panel's budget. */
  events: readonly ClockAgendaEvent[]
}

export type {
  ClockAgendaForecast,
  ClockAgendaForecastHour,
  PrecipitationKind,
} from "./clockAgendaForecast.ts"

const COMPACT_PANEL_MAX_HEIGHT = 200

/**
 * How much of the view's vertical whitespace survives once events are on the
 * panel. The airy rhythm this view inherits from `ClockWeatherView` reads well
 * with three blocks on the glass; with an agenda under them it is the gaps, not
 * the rows, that have to give — at full spacing a 960x540 M5Paper finished two
 * event rows and cut the third, and cut the top off the clock as well.
 */
const AGENDA_GAP_SCALE = 0.5

/** Every event row is `fontSize × this`, matching the rows' `lineHeight`. */
const EVENT_LINE_HEIGHT = 1.1

/** The agenda box's border, in px. A hairline at 1 px breaks up in a dither. */
const AGENDA_BOX_BORDER_WIDTH = 2

/** The large event-time column, in em of the row's font. */
const EVENT_TIME_COLUMN_EM = 3.4

export const ClockAgendaView = ({
  width,
  height,
  colorMode,
  time,
  date,
  weekdayShort,
  shortDate,
  temperatureText,
  conditionText,
  forecast,
  events,
}: ClockAgendaViewProps) => {
  const tones = getToneRoles({ colorMode })
  const isCompactPanel = height <= COMPACT_PANEL_MAX_HEIGHT
  const hasTemperature =
    temperatureText !== undefined && temperatureText !== ""
  const hasCondition =
    conditionText !== undefined && conditionText !== ""
  const hasWeather = hasTemperature || hasCondition
  const hasEvents = events.length > 0

  const horizontalPadding = Math.round(width * 0.04)
  const availableWidth = width - horizontalPadding * 2
  const readableFloor = READABLE_FONT_FLOOR_PX[colorMode]

  const isForecastLayout =
    width >= FORECAST_MIN_WIDTH &&
    height >= FORECAST_MIN_HEIGHT &&
    forecast !== undefined &&
    forecast.hours.length >= 2

  if (isForecastLayout) {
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

    const topPadding = Math.round(height * 0.024)
    const bottomBreathingRoom = Math.round(height * 0.02)
    const fittedForecastTime = fitText({
      baseFontSize: Math.round(height * 0.212),
      minimumFontSize: readableFloor,
      availableWidth: Math.round(availableWidth * 0.56),
      text: time,
    })
    const headerHeight = Math.max(
      fittedForecastTime.fontSize,
      Math.round(height * 0.19),
    )
    const headerDividerCost = 10
    const headerBottomGap = Math.round(
      height * (hasEvents ? 0.02 : 0.045),
    )
    const middleHeight = Math.round(
      height * (hasEvents ? 0.34 : 0.46),
    )
    const forecastAgendaGap = Math.round(height * 0.022)
    const forecastEventFontSize = Math.round(height * 0.056)
    const forecastEventRowGap = Math.round(height * 0.008)
    const forecastRowPaddingVertical = Math.round(
      height * 0.006,
    )
    const forecastRowPaddingHorizontal = Math.round(
      width * 0.009,
    )
    const forecastMarkerWidth = Math.max(
      4,
      Math.round(width * 0.006),
    )
    const forecastEventRowHeight =
      forecastEventRowGap +
      forecastRowPaddingVertical * 2 +
      Math.ceil(forecastEventFontSize * EVENT_LINE_HEIGHT)
    const usedHeight =
      topPadding +
      headerHeight +
      headerDividerCost +
      headerBottomGap +
      middleHeight +
      forecastAgendaGap +
      8
    const visibleForecastEvents = events.slice(
      0,
      countRowsThatFit({
        availableHeight:
          height - usedHeight - bottomBreathingRoom,
        rowHeight: forecastEventRowHeight,
      }),
    )
    const hasVisibleForecastEvents =
      visibleForecastEvents.length > 0

    const forecastEventTimeWidth = Math.ceil(
      forecastEventFontSize * EVENT_TIME_COLUMN_EM,
    )
    const forecastSummaryGap = Math.round(width * 0.018)
    const forecastSummaryMaxWidth = Math.max(
      0,
      availableWidth -
        forecastMarkerWidth -
        forecastRowPaddingHorizontal * 2 -
        forecastEventTimeWidth -
        forecastSummaryGap,
    )

    const { weekdayPill, dateLabel } =
      deriveHeaderDateParts({
        date,
        weekdayShort,
        shortDate,
      })
    const timeSegments = splitClockTimeSegments(time)
    const pillFontSize = Math.max(
      readableFloor,
      Math.round(height * 0.044),
    )
    const headerDateFontSize = Math.round(height * 0.088)

    // Left hero weather + Low-High thermometer range bar
    const leftColumnWidth = Math.round(
      availableWidth * 0.31,
    )
    const rightColumnWidth =
      availableWidth - leftColumnWidth - 20
    const heroTemperatureSize = Math.round(height * 0.135)
    const heroConditionSize = Math.max(
      readableFloor,
      Math.round(height * 0.048),
    )
    const heroRangeFontSize = Math.max(
      readableFloor,
      Math.round(height * 0.042),
    )
    const heroIconSize = Math.round(height * 0.105)
    const conditionShapes = forecast.condition
      ? WEATHER_MARK_SHAPES[forecast.condition]
      : undefined
    const rangeSpan = Math.max(
      1,
      forecast.highTemperature - forecast.lowTemperature,
    )
    const clampedRangeFraction = Math.max(
      0,
      Math.min(
        1,
        (forecast.currentTemperature -
          forecast.lowTemperature) /
          rangeSpan,
      ),
    )
    const rangeTrackWidth = Math.max(
      44,
      leftColumnWidth - Math.round(width * 0.145),
    )
    const rangeDotRadius = Math.max(
      5,
      Math.round(height * 0.012),
    )
    const rangeTrackHeight = Math.max(
      6,
      Math.round(height * 0.016),
    )
    const rangeDotLeft = Math.round(
      clampedRangeFraction *
        Math.max(0, rangeTrackWidth - rangeDotRadius * 2),
    )

    // Right dual-track chart: temperature curve above, rain bars below when >= 20%
    const chartHours = forecast.hours.slice(
      0,
      MAX_FORECAST_CHART_HOURS,
    )
    const peakRainProbability = chartHours.reduce(
      (highest, hour) =>
        Math.max(
          highest,
          hour.precipitationProbability ?? 0,
        ),
      0,
    )
    const hasRain =
      peakRainProbability >= RAIN_CHANCE_SHOWN_FROM

    // Hazard callouts under the range bar: what falls, then high wind. Each
    // is one line; the column draws only the lines that finish inside it.
    const precipitationSummary =
      summarizeForecastPrecipitation(chartHours)
    const windSummary = summarizeForecastWind(chartHours)
    const calloutFontSize = Math.max(
      readableFloor,
      Math.round(height * 0.042),
    )
    const calloutGap = Math.round(height * 0.016)
    const calloutLineHeight = 1.15
    const calloutMarkSize = Math.round(
      calloutFontSize * 1.15,
    )
    const conditionLineHeight = hasCondition
      ? Math.round(height * 0.02) +
        Math.ceil(heroConditionSize * 1.1)
      : 0
    const heroBlockHeight =
      Math.max(heroIconSize, heroTemperatureSize) +
      Math.round(height * 0.022) +
      Math.max(rangeDotRadius * 2, heroRangeFontSize)
    const calloutRowHeight =
      calloutGap +
      Math.max(
        calloutMarkSize,
        Math.ceil(calloutFontSize * calloutLineHeight),
      )
    const precipitationCallouts = precipitationSummary
      ? [{ key: "precipitation", ...precipitationSummary }]
      : []
    const windCallouts = windSummary
      ? [
          {
            key: "wind",
            markCondition: "windy" as const,
            ...windSummary,
          },
        ]
      : []
    const calloutCount =
      precipitationCallouts.length + windCallouts.length
    const rowsBesideCondition = countRowsThatFit({
      availableHeight:
        middleHeight -
        heroBlockHeight -
        conditionLineHeight,
      rowHeight: calloutRowHeight,
    })
    // The mark beside the temperature already draws the condition, so its
    // words give up their line before a high wind goes unsaid.
    const isConditionLineShown =
      hasCondition &&
      (windCallouts.length === 0 || rowsBesideCondition > 0)
    const calloutRowCount = isConditionLineShown
      ? rowsBesideCondition
      : countRowsThatFit({
          availableHeight: middleHeight - heroBlockHeight,
          rowHeight: calloutRowHeight,
        })
    // The chart draws precipitation too, but nothing else on the panel shows
    // wind, so wind takes the line when only one fits.
    const visibleCallouts = (
      calloutCount <= calloutRowCount
        ? [...precipitationCallouts, ...windCallouts]
        : [...windCallouts, ...precipitationCallouts]
    ).slice(0, calloutRowCount)
    const calloutTextWidth =
      leftColumnWidth - calloutMarkSize - 8
    const smallLabelFontSize = Math.max(
      readableFloor,
      Math.round(height * 0.042),
    )
    const chartTempFontSize = Math.max(
      readableFloor,
      Math.round(height * 0.048),
    )
    const rainLabelFontSize = Math.max(
      readableFloor,
      Math.round(height * 0.036),
    )

    const svgWidth = rightColumnWidth
    const svgHeight = middleHeight
    const bottomAxisHeight = smallLabelFontSize + 8
    const rainTrackHeight = hasRain
      ? Math.round(middleHeight * 0.27)
      : 0
    const trackGapHeight = hasRain
      ? rainLabelFontSize + 8
      : 0
    const rainBaselineY = svgHeight - bottomAxisHeight
    const tempBaselineY =
      rainBaselineY - rainTrackHeight - trackGapHeight
    const curveTopY = chartTempFontSize + 10
    const curveBottomY = Math.max(
      curveTopY + 14,
      tempBaselineY - 12,
    )
    const curveSpanY = Math.max(
      14,
      curveBottomY - curveTopY,
    )

    const plottedTemperatures = chartHours.map(
      (hour) => hour.temperature,
    )
    const minimumTemp = Math.min(...plottedTemperatures)
    const maximumTemp = Math.max(...plottedTemperatures)
    const temperatureSpan = Math.max(
      2,
      maximumTemp - minimumTemp,
    )
    const horizontalPlotInset = Math.round(svgWidth * 0.055)
    const plotWidth = Math.max(
      1,
      svgWidth - horizontalPlotInset * 2,
    )
    const stepX =
      chartHours.length > 1
        ? plotWidth / (chartHours.length - 1)
        : 0
    const chartPoints: readonly ChartPoint[] =
      chartHours.map((hour, index) => ({
        coordinateX: horizontalPlotInset + index * stepX,
        coordinateY:
          curveTopY +
          (1 -
            (hour.temperature - minimumTemp) /
              temperatureSpan) *
            curveSpanY,
      }))
    const labeledIndices = selectForecastLabelIndices(
      chartHours.length,
    )
    const rainBarWidth = Math.max(
      8,
      Math.min(
        28,
        Math.round(horizontalPlotInset * 1.6),
        Math.round(
          (plotWidth / Math.max(1, chartHours.length)) *
            0.56,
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
        : svgWidth
    const rainMarkGap = 2
    const markedRainLabelWidth =
      rainLabelFontSize +
      rainMarkGap +
      Math.max(
        0,
        ...labeledIndices.map((index) =>
          estimateChanceLabelWidth({
            probability:
              chartHours[index]?.precipitationProbability ??
              0,
            fontSize: rainLabelFontSize,
          }),
        ),
      )
    // A label at either end may reach a little past the chart, but not into
    // the column beside it or off the panel.
    const closestLabelToEdge = Math.min(
      chartPoints[labeledIndices.at(0) ?? 0]?.coordinateX ??
        0,
      svgWidth -
        (chartPoints[labeledIndices.at(-1) ?? 0]
          ?.coordinateX ?? 0),
    )
    const isRainMarkShown =
      markedRainLabelWidth <= labelStopSpacing - 4 &&
      markedRainLabelWidth / 2 <= closestLabelToEdge + 8
    const rainLabelBoxWidth = isRainMarkShown
      ? Math.max(labelBoxWidth, markedRainLabelWidth)
      : labelBoxWidth

    const buildForecastEventRowStyle = (
      isNextEvent: boolean,
    ): CSSProperties => ({
      display: "flex",
      flexDirection: "row",
      alignItems: "baseline",
      marginTop: forecastEventRowGap,
      paddingTop: forecastRowPaddingVertical,
      paddingBottom: forecastRowPaddingVertical,
      paddingLeft: forecastRowPaddingHorizontal,
      paddingRight: forecastRowPaddingHorizontal,
      borderLeftWidth: forecastMarkerWidth,
      borderLeftStyle: "solid",
      borderLeftColor: !isNextEvent
        ? tones.paper
        : (tones.band ?? tones.ink),
      ...(isNextEvent && tones.band !== null
        ? {
            backgroundColor: tones.band,
            borderRadius: Math.round(height * 0.012),
          }
        : {}),
    })

    return (
      <div
        style={{
          ...buildPanelRootStyle({
            width,
            height,
            colorMode,
          }),
          alignItems: "center",
          justifyContent: hasVisibleForecastEvents
            ? "flex-start"
            : "center",
          paddingTop: hasVisibleForecastEvents
            ? topPadding
            : 0,
          paddingLeft: horizontalPadding,
          paddingRight: horizontalPadding,
        }}
      >
        {/* Header: Time left (gray punctuation on gray panels), black weekday pill + date right */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            width: availableWidth,
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              width: availableWidth,
              height: headerHeight,
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "baseline",
                fontSize: fittedForecastTime.fontSize,
                letterSpacing:
                  fittedForecastTime.letterSpacing,
                fontWeight: 700,
                lineHeight: 1,
                whiteSpace: "nowrap",
                color: tones.anchor,
              }}
            >
              {timeSegments.map((segment) => (
                <span
                  key={segment.role}
                  style={{
                    color: segment.isSecondary
                      ? tones.secondaryText
                      : tones.anchor,
                  }}
                >
                  {segment.text}
                </span>
              ))}
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
              }}
            >
              {weekdayPill !== "" ? (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    paddingLeft: Math.round(width * 0.016),
                    paddingRight: Math.round(width * 0.016),
                    paddingTop: Math.round(height * 0.014),
                    paddingBottom: Math.round(
                      height * 0.014,
                    ),
                    borderRadius: Math.round(height * 0.02),
                    backgroundColor: tones.ink,
                    color: tones.paper,
                    fontSize: pillFontSize,
                    fontWeight: 700,
                    lineHeight: 1,
                    letterSpacing: "0.08em",
                    whiteSpace: "nowrap",
                  }}
                >
                  {weekdayPill}
                </div>
              ) : null}
              <div
                style={{
                  display: "flex",
                  fontSize: headerDateFontSize,
                  fontWeight: 700,
                  lineHeight: 1,
                  whiteSpace: "nowrap",
                  color: tones.secondaryText,
                  marginLeft:
                    weekdayPill !== ""
                      ? Math.round(width * 0.018)
                      : 0,
                }}
              >
                {dateLabel}
              </div>
            </div>
          </div>
          <div
            style={{
              display: "flex",
              width: availableWidth,
              height: 2,
              backgroundColor: subtleRule,
              marginTop: 8,
            }}
          />
        </div>

        {/* Middle band: current weather + range bar left, dual-track temp & rain graph right */}
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            width: availableWidth,
            height: middleHeight,
            marginTop: headerBottomGap,
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              alignItems: "flex-start",
              width: leftColumnWidth,
              height: middleHeight,
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
              }}
            >
              {conditionShapes ? (
                <svg
                  width={heroIconSize}
                  height={heroIconSize}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke={tones.ink}
                  strokeWidth={2.1}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  {conditionShapes.map((shape) => (
                    <path
                      key={shape.pathData}
                      d={shape.pathData}
                      transform={shape.transform}
                      strokeWidth={shape.strokeWidth}
                    />
                  ))}
                </svg>
              ) : null}
              {hasTemperature ? (
                <div
                  style={{
                    display: "flex",
                    fontSize: heroTemperatureSize,
                    fontWeight: 700,
                    lineHeight: 1,
                    whiteSpace: "nowrap",
                    color: tones.anchor,
                    marginLeft: conditionShapes ? 10 : 0,
                  }}
                >
                  {temperatureText}
                </div>
              ) : null}
            </div>
            {isConditionLineShown ? (
              <div
                style={{
                  display: "block",
                  fontSize: heroConditionSize,
                  fontWeight: 700,
                  lineHeight: 1.1,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  maxWidth: leftColumnWidth,
                  color: tones.secondaryText,
                  marginTop: Math.round(height * 0.02),
                }}
              >
                {conditionText}
              </div>
            ) : null}
            <div
              style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                marginTop: Math.round(height * 0.022),
              }}
            >
              <div
                style={{
                  display: "flex",
                  fontSize: heroRangeFontSize,
                  fontWeight: 700,
                  lineHeight: 1,
                  whiteSpace: "nowrap",
                  color: tones.secondaryText,
                }}
              >
                {forecast.lowText}
              </div>
              <div
                style={{
                  display: "flex",
                  position: "relative",
                  alignItems: "center",
                  width: rangeTrackWidth,
                  height: rangeDotRadius * 2,
                  marginLeft: 8,
                  marginRight: 8,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    width: rangeTrackWidth,
                    height: rangeTrackHeight,
                    borderRadius: rangeTrackHeight,
                    backgroundColor: subtleRule,
                  }}
                />
                <div
                  style={{
                    display: "flex",
                    position: "absolute",
                    left: rangeDotLeft,
                    top: 0,
                    width: rangeDotRadius * 2,
                    height: rangeDotRadius * 2,
                    borderRadius: rangeDotRadius * 2,
                    backgroundColor: tones.ink,
                  }}
                />
              </div>
              <div
                style={{
                  display: "flex",
                  fontSize: heroRangeFontSize,
                  fontWeight: 700,
                  lineHeight: 1,
                  whiteSpace: "nowrap",
                  color: tones.ink,
                }}
              >
                {forecast.highText}
              </div>
            </div>
            {visibleCallouts.map((callout) => {
              const fittedCallout = fitForecastCallout({
                text: callout.text,
                shortText: callout.shortText,
                hourText: callout.hourText,
                availableWidth: calloutTextWidth,
                baseFontSize: calloutFontSize,
                minimumFontSize: readableFloor,
              })
              return (
                <div
                  key={callout.key}
                  style={{
                    display: "flex",
                    flexDirection: "row",
                    alignItems: "center",
                    marginTop: calloutGap,
                    maxWidth: leftColumnWidth,
                  }}
                >
                  <svg
                    width={calloutMarkSize}
                    height={calloutMarkSize}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke={tones.ink}
                    strokeWidth={2.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{ flexShrink: 0 }}
                    aria-hidden="true"
                  >
                    {WEATHER_MARK_SHAPES[
                      callout.markCondition
                    ].map((shape) => (
                      <path
                        key={shape.pathData}
                        d={shape.pathData}
                        transform={shape.transform}
                        strokeWidth={shape.strokeWidth}
                      />
                    ))}
                  </svg>
                  <div
                    style={{
                      display: "flex",
                      fontSize: fittedCallout.fontSize,
                      letterSpacing:
                        fittedCallout.letterSpacing,
                      fontWeight: 700,
                      lineHeight: calloutLineHeight,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      maxWidth: calloutTextWidth,
                      color: tones.ink,
                      marginLeft: 8,
                    }}
                  >
                    {fittedCallout.text}
                    {fittedCallout.hourText !==
                    undefined ? (
                      <span
                        style={{
                          color: tones.secondaryText,
                          marginLeft: Math.round(
                            fittedCallout.fontSize * 0.3,
                          ),
                        }}
                      >
                        {`· ${fittedCallout.hourText}`}
                      </span>
                    ) : null}
                  </div>
                </div>
              )
            })}
          </div>

          <div
            style={{
              display: "flex",
              position: "relative",
              width: svgWidth,
              height: svgHeight,
            }}
          >
            <svg
              width={svgWidth}
              height={svgHeight}
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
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
                x2={svgWidth}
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
                  {chartHours.map((hour, index) => {
                    const rainProbability =
                      hour.precipitationProbability ?? 0
                    const point = chartPoints[index]
                    if (
                      rainProbability <
                        RAIN_CHANCE_SHOWN_FROM ||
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
                        svgWidth - rainBarWidth,
                        point.coordinateX -
                          rainBarWidth / 2,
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
                        fill={
                          isSnowBar ? tones.paper : barFill
                        }
                        stroke={
                          isBarOutlined ? tones.ink : "none"
                        }
                        strokeWidth={
                          isBarOutlined ? 1.5 : 0
                        }
                      />
                    )
                  })}
                  <line
                    x1={0}
                    y1={rainBaselineY}
                    x2={svgWidth}
                    y2={rainBaselineY}
                    stroke={subtleRule}
                    strokeWidth={2}
                  />
                </g>
              ) : null}
            </svg>
            {labeledIndices.map((index) => {
              const hour = chartHours[index]
              const point = chartPoints[index]
              if (!hour || !point) {
                return null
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
                      fontSize: chartTempFontSize,
                      fontWeight: 700,
                      lineHeight: 1,
                      whiteSpace: "nowrap",
                      color: tones.ink,
                      position: "absolute",
                      left:
                        point.coordinateX -
                        labelBoxWidth / 2,
                      top: Math.max(
                        0,
                        point.coordinateY -
                          chartTempFontSize -
                          8,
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
                        fontSize: rainLabelFontSize,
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
                        <svg
                          width={rainLabelFontSize}
                          height={rainLabelFontSize}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke={tones.secondaryText}
                          strokeWidth={2.6}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          style={{
                            flexShrink: 0,
                            marginRight: rainMarkGap,
                          }}
                          aria-hidden="true"
                        >
                          {WEATHER_MARK_SHAPES[
                            PRECIPITATION_KIND_MARK[
                              hour.precipitationKind
                            ]
                          ].map((shape) => (
                            <path
                              key={shape.pathData}
                              d={shape.pathData}
                              transform={shape.transform}
                              strokeWidth={
                                shape.strokeWidth
                              }
                            />
                          ))}
                        </svg>
                      ) : null}
                      {`${rainProbability}%`}
                    </div>
                  ) : null}
                  <div
                    style={{
                      display: "flex",
                      fontSize: smallLabelFontSize,
                      fontWeight: 700,
                      lineHeight: 1,
                      whiteSpace: "nowrap",
                      color: tones.secondaryText,
                      position: "absolute",
                      left:
                        point.coordinateX -
                        labelBoxWidth / 2,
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
        </div>

        {/* Open unboxed editorial agenda */}
        {!hasVisibleForecastEvents ? null : (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "stretch",
              width: availableWidth,
              marginTop: forecastAgendaGap,
              paddingTop: 6,
              borderTopWidth: 2,
              borderTopStyle: "solid",
              borderTopColor: subtleRule,
            }}
          >
            {visibleForecastEvents.map(
              (event, eventIndex) => (
                <div
                  key={`${event.timeText}-${event.summary}`}
                  style={buildForecastEventRowStyle(
                    eventIndex === 0,
                  )}
                >
                  <div
                    style={{
                      display: "flex",
                      fontSize: forecastEventFontSize,
                      fontWeight: 700,
                      lineHeight: EVENT_LINE_HEIGHT,
                      whiteSpace: "nowrap",
                      color: tones.label,
                      width: forecastEventTimeWidth,
                      flexShrink: 0,
                    }}
                  >
                    {event.timeText}
                  </div>
                  <div
                    style={{
                      display: "block",
                      fontSize: forecastEventFontSize,
                      fontWeight: 700,
                      lineHeight: EVENT_LINE_HEIGHT,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      minWidth: 0,
                      maxWidth: forecastSummaryMaxWidth,
                      marginLeft: forecastSummaryGap,
                      color: tones.ink,
                    }}
                  >
                    {event.summary}
                  </div>
                </div>
              ),
            )}
          </div>
        )}
      </div>
    )
  }

  // With an event present the time cedes height to the agenda; without one the
  // proportions match ClockWeatherView. On the compact pHAT the time shrinks
  // further still when events are present, moving it up to free vertical room
  // for a stack of event rows.
  const fittedTime = fitText({
    baseFontSize: Math.round(
      height *
        (hasEvents
          ? isCompactPanel
            ? 0.2
            : 0.3
          : hasWeather
            ? 0.36
            : 0.42),
    ),
    minimumFontSize: readableFloor,
    availableWidth,
    text: time,
  })

  const compactInfoText = [
    date,
    temperatureText ?? "",
    conditionText ?? "",
  ].join(" ")
  const fittedCompactInfo = fitText({
    baseFontSize: Math.round(height * 0.12),
    minimumFontSize: readableFloor,
    availableWidth,
    text: compactInfoText,
  })
  const compactInfoFontSize = fittedCompactInfo.fontSize
  const compactTemperatureFontSize = Math.round(
    compactInfoFontSize * 1.25,
  )

  // The date is the widest single string this view ever draws — a long one
  // ("Wednesday, September 11") beats "4:59 AM" for character count — so it is
  // fitted to the panel exactly like the time. Left unfitted it wrapped onto a
  // second line on the 13.3" Impressions, which also broke the centered column.
  const fittedDate = fitText({
    baseFontSize: Math.round(height * 0.13),
    minimumFontSize: readableFloor,
    availableWidth,
    text: date,
  })
  const largeTemperatureFontSize = Math.round(height * 0.14)
  const largeConditionFontSize = Math.round(height * 0.075)
  const eventTimeFontSize = Math.round(height * 0.07)
  const eventSummaryFontSize = Math.round(height * 0.07)
  // Compact rows sit at the readable floor so as many fit as legibility allows,
  // with the time nudged up so it reads as the row's anchor.
  const compactEventTimeFontSize = Math.round(
    readableFloor * 1.15,
  )
  const compactEventSummaryFontSize = readableFloor

  // Every vertical gap in the view, named once so the layout maths below and
  // the style objects further down can never disagree about the rhythm. With
  // events on the panel they all tighten together; with none the view keeps
  // ClockWeatherView's spacing, because on a free day it *is* that view.
  const gapScale = hasEvents ? AGENDA_GAP_SCALE : 1
  const compactInfoGap = Math.round(
    height * 0.05 * gapScale,
  )
  const compactAgendaGap = Math.round(
    height * 0.03 * gapScale,
  )
  const compactEventRowGap = Math.round(
    height * 0.01 * gapScale,
  )
  const dateGap = Math.round(height * 0.045 * gapScale)
  const weatherGap = Math.round(height * 0.05 * gapScale)
  const agendaGap = Math.round(height * 0.05 * gapScale)
  const eventRowGap = Math.round(height * 0.015 * gapScale)
  const pinnedTopPadding = Math.round(height * 0.04)
  // Held back from the row budget. A row that ends on the last pixel row reads
  // as clipped even when it is not, and it is one rounding change away from
  // actually being clipped.
  const bottomBreathingRoom = Math.round(height * 0.02)

  // The large agenda block. A mode with a gray for rules draws a rounded box
  // around it; the next event takes a light band where the mode has a gray
  // light enough for black text, and an ink bar at its left edge where it
  // does not (grayscale4's 144 band did not separate the rows well enough).
  // Every row carries the bar's width, painted or not, so the times align.
  const hasAgendaBox = tones.rule !== null
  const agendaBoxBorderWidth = hasAgendaBox
    ? AGENDA_BOX_BORDER_WIDTH
    : 0
  const agendaBoxPaddingVertical = hasAgendaBox
    ? Math.round(height * 0.015)
    : 0
  // The box's sides and the rows' own padding come out of the summary's width,
  // so they stay narrow: a 32-character summary ("Neighborhood Book Club
  // Gathering", 565 px in bold at 34 px) must still finish at 800 px wide, as
  // it did before the box existed.
  const agendaBoxPaddingHorizontal = hasAgendaBox
    ? Math.round(width * 0.005)
    : 0
  const eventRowPaddingVertical = Math.round(height * 0.006)
  const eventRowPaddingHorizontal = Math.round(
    width * 0.0075,
  )
  const nextEventMarkerWidth = Math.max(
    3,
    Math.round(width * 0.0075),
  )

  // What the blocks above the agenda cost, so the rows get exactly the height
  // that is actually left. Every term mirrors a style object below: the time,
  // date and weather lines are `lineHeight: 1`, so their ink height is their
  // font size, and a weather row is as tall as its tallest member.
  const compactWeatherRowHeight = hasTemperature
    ? compactTemperatureFontSize
    : compactInfoFontSize
  const largeWeatherRowHeight = hasTemperature
    ? largeTemperatureFontSize
    : largeConditionFontSize
  const headerHeight = isCompactPanel
    ? pinnedTopPadding +
      fittedTime.fontSize +
      compactInfoGap +
      compactWeatherRowHeight +
      compactAgendaGap
    : fittedTime.fontSize +
      dateGap +
      fittedDate.fontSize +
      (hasWeather
        ? weatherGap + largeWeatherRowHeight
        : 0) +
      agendaGap +
      agendaBoxBorderWidth * 2 +
      agendaBoxPaddingVertical * 2

  const eventRowHeight = isCompactPanel
    ? compactEventRowGap +
      Math.ceil(
        compactEventTimeFontSize * EVENT_LINE_HEIGHT,
      )
    : eventRowGap +
      eventRowPaddingVertical * 2 +
      Math.ceil(
        Math.max(eventTimeFontSize, eventSummaryFontSize) *
          EVENT_LINE_HEIGHT,
      )

  // Only the rows that finish on the glass are drawn. The dropped ones are the
  // least imminent, and they arrive on a later repaint as the earlier events
  // start and leave the list.
  const visibleEvents = events.slice(
    0,
    countRowsThatFit({
      availableHeight:
        height - headerHeight - bottomBreathingRoom,
      rowHeight: eventRowHeight,
    }),
  )
  const hasVisibleEvents = visibleEvents.length > 0

  // Pin the time to the top once a compact panel is carrying events. The row
  // count above already guarantees the column fits, so this is about stability
  // rather than overflow: the pHAT's agenda gains and loses rows through the
  // day, and a centered column would walk the clock up and down the glass on
  // every repaint. Pinned, the time stays where the reader last saw it. With no
  // events the view still centers, so it reads identically to ClockWeatherView
  // on a free day.
  const isPinnedToTop = isCompactPanel && hasVisibleEvents
  const rootStyle: CSSProperties = {
    ...buildPanelRootStyle({
      width,
      height,
      colorMode,
    }),
    alignItems: "center",
    justifyContent: isPinnedToTop ? "flex-start" : "center",
    paddingTop: isPinnedToTop ? pinnedTopPadding : 0,
    paddingLeft: horizontalPadding,
    paddingRight: horizontalPadding,
  }

  // Event summaries never wrap (one row each), so a long title would otherwise
  // run off the right edge. Cap each summary to the row's remaining width and
  // ellipsis-truncate — both render engines honor this with nowrap + hidden.
  const compactSummaryMaxWidth =
    availableWidth -
    Math.round(width * 0.2) -
    Math.round(width * 0.02)
  // Sized to the widest time a row carries, not to the panel: "All day" is
  // 3.28 em in bold Atkinson Hyperlegible and "10:45p" 3.11 em.
  const largeEventTimeWidth = Math.ceil(
    eventTimeFontSize * EVENT_TIME_COLUMN_EM,
  )
  const largeSummaryMaxWidth = Math.max(
    0,
    availableWidth -
      agendaBoxBorderWidth * 2 -
      agendaBoxPaddingHorizontal * 2 -
      nextEventMarkerWidth -
      eventRowPaddingHorizontal * 2 -
      largeEventTimeWidth -
      Math.round(width * 0.02),
  )

  const timeStyle: CSSProperties = {
    display: "flex",
    fontSize: fittedTime.fontSize,
    letterSpacing: fittedTime.letterSpacing,
    fontWeight: 700,
    lineHeight: 1,
    whiteSpace: "nowrap",
    color: tones.anchor,
  }

  const compactInfoRowStyle: CSSProperties = {
    display: "flex",
    flexDirection: "row",
    alignItems: "center",
    marginTop: compactInfoGap,
  }

  const compactDateStyle: CSSProperties = {
    display: "flex",
    fontSize: compactInfoFontSize,
    letterSpacing: fittedCompactInfo.letterSpacing,
    fontWeight: 700,
    lineHeight: 1,
    whiteSpace: "nowrap",
    color: tones.secondaryText,
  }

  const compactSeparatorStyle: CSSProperties = {
    display: "flex",
    fontSize: compactInfoFontSize,
    fontWeight: 700,
    lineHeight: 1,
    marginLeft: Math.round(width * 0.02),
    marginRight: Math.round(width * 0.02),
    color: tones.secondaryText,
  }

  const compactTemperatureStyle: CSSProperties = {
    display: "flex",
    fontSize: compactTemperatureFontSize,
    fontWeight: 700,
    lineHeight: 1,
    color: tones.anchor,
  }

  const compactConditionStyle: CSSProperties = {
    display: "flex",
    fontSize: compactInfoFontSize,
    letterSpacing: fittedCompactInfo.letterSpacing,
    fontWeight: 700,
    lineHeight: 1,
    whiteSpace: "nowrap",
    marginLeft: Math.round(width * 0.02),
    color: tones.secondaryText,
  }

  const largeDateStyle: CSSProperties = {
    display: "flex",
    fontSize: fittedDate.fontSize,
    letterSpacing: fittedDate.letterSpacing,
    fontWeight: 700,
    lineHeight: 1,
    whiteSpace: "nowrap",
    marginTop: dateGap,
    color: tones.secondaryText,
  }

  const largeWeatherRowStyle: CSSProperties = {
    display: "flex",
    flexDirection: "row",
    alignItems: "center",
    marginTop: weatherGap,
  }

  const largeTemperatureStyle: CSSProperties = {
    display: "flex",
    fontSize: largeTemperatureFontSize,
    fontWeight: 700,
    lineHeight: 1,
    color: tones.anchor,
  }

  const largeConditionStyle: CSSProperties = {
    display: "flex",
    fontSize: largeConditionFontSize,
    fontWeight: 700,
    lineHeight: 1,
    whiteSpace: "nowrap",
    marginLeft: Math.round(width * 0.025),
    color: tones.secondaryText,
  }

  // The compact pHAT stacks its imminent events as tight time + summary rows,
  // sized so a handful fit above the fold on a 122px panel.
  const compactAgendaBlockStyle: CSSProperties = {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    marginTop: compactAgendaGap,
  }

  const compactEventRowStyle: CSSProperties = {
    display: "flex",
    flexDirection: "row",
    alignItems: "baseline",
    marginTop: compactEventRowGap,
  }

  const compactEventTimeStyle: CSSProperties = {
    display: "flex",
    fontSize: compactEventTimeFontSize,
    fontWeight: 700,
    lineHeight: 1.1,
    whiteSpace: "nowrap",
    color: tones.label,
    width: Math.round(width * 0.2),
    flexShrink: 0,
  }

  // `block`, NOT `flex`: text-overflow only applies to a block container, so as
  // a flex box Chromium silently drops the ellipsis and lets a long summary run
  // off the panel edge. `minWidth: 0` is equally load-bearing — a flex child
  // defaults to `min-width: auto` and refuses to shrink below its nowrap text,
  // so `maxWidth` never binds without it.
  const compactEventSummaryStyle: CSSProperties = {
    display: "block",
    fontSize: compactEventSummaryFontSize,
    fontWeight: 700,
    lineHeight: 1.1,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    minWidth: 0,
    maxWidth: compactSummaryMaxWidth,
    marginLeft: Math.round(width * 0.02),
  }

  // Centered on the panel by the root, sized to its widest row (capped at the
  // text width), with every row stretched to that width and starting at its
  // left edge. Centering the rows themselves staggered the times.
  const agendaBlockStyle: CSSProperties = {
    display: "flex",
    flexDirection: "column",
    alignItems: "stretch",
    maxWidth: availableWidth,
    marginTop: agendaGap,
    paddingTop: agendaBoxPaddingVertical,
    paddingBottom: agendaBoxPaddingVertical,
    paddingLeft: agendaBoxPaddingHorizontal,
    paddingRight: agendaBoxPaddingHorizontal,
    ...(tones.rule === null
      ? {}
      : {
          borderWidth: agendaBoxBorderWidth,
          borderStyle: "solid",
          borderColor: tones.rule,
          borderRadius: Math.round(height * 0.02),
        }),
  }

  const getEventRowMarkerColor = (isNextEvent: boolean) => {
    if (!isNextEvent) {
      return tones.paper
    }
    return tones.band ?? tones.ink
  }

  const buildEventRowStyle = (
    isNextEvent: boolean,
  ): CSSProperties => ({
    display: "flex",
    flexDirection: "row",
    alignItems: "baseline",
    marginTop: eventRowGap,
    paddingTop: eventRowPaddingVertical,
    paddingBottom: eventRowPaddingVertical,
    paddingLeft: eventRowPaddingHorizontal,
    paddingRight: eventRowPaddingHorizontal,
    borderLeftWidth: nextEventMarkerWidth,
    borderLeftStyle: "solid",
    borderLeftColor: getEventRowMarkerColor(isNextEvent),
    ...(isNextEvent && tones.band !== null
      ? {
          backgroundColor: tones.band,
          borderRadius: Math.round(height * 0.012),
        }
      : {}),
  })

  const eventTimeStyle: CSSProperties = {
    display: "flex",
    fontSize: eventTimeFontSize,
    fontWeight: 700,
    lineHeight: 1.1,
    whiteSpace: "nowrap",
    color: tones.label,
    width: largeEventTimeWidth,
    flexShrink: 0,
  }

  /** Block + minWidth 0 for the same reason as the compact style above. */
  const eventSummaryStyle: CSSProperties = {
    display: "block",
    fontSize: eventSummaryFontSize,
    fontWeight: 700,
    lineHeight: 1.1,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    minWidth: 0,
    maxWidth: largeSummaryMaxWidth,
    marginLeft: Math.round(width * 0.02),
  }

  return (
    <div style={rootStyle}>
      <div style={timeStyle}>{time}</div>

      {isCompactPanel ? (
        <div style={compactInfoRowStyle}>
          <div style={compactDateStyle}>{date}</div>
          {hasWeather ? (
            <div style={compactSeparatorStyle}>·</div>
          ) : null}
          {hasTemperature ? (
            <div style={compactTemperatureStyle}>
              {temperatureText}
            </div>
          ) : null}
          {hasCondition ? (
            <div style={compactConditionStyle}>
              {conditionText}
            </div>
          ) : null}
        </div>
      ) : (
        <div style={largeDateStyle}>{date}</div>
      )}

      {isCompactPanel || !hasWeather ? null : (
        <div style={largeWeatherRowStyle}>
          {hasTemperature ? (
            <div style={largeTemperatureStyle}>
              {temperatureText}
            </div>
          ) : null}
          {hasCondition ? (
            <div style={largeConditionStyle}>
              {conditionText}
            </div>
          ) : null}
        </div>
      )}

      {!hasVisibleEvents ? null : isCompactPanel ? (
        <div style={compactAgendaBlockStyle}>
          {visibleEvents.map((event) => (
            <div
              key={`${event.timeText}-${event.summary}`}
              style={compactEventRowStyle}
            >
              <div style={compactEventTimeStyle}>
                {event.timeText}
              </div>
              <div style={compactEventSummaryStyle}>
                {event.summary}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div style={agendaBlockStyle}>
          {visibleEvents.map((event, eventIndex) => (
            <div
              key={`${event.timeText}-${event.summary}`}
              style={buildEventRowStyle(eventIndex === 0)}
            >
              <div style={eventTimeStyle}>
                {event.timeText}
              </div>
              <div style={eventSummaryStyle}>
                {event.summary}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
