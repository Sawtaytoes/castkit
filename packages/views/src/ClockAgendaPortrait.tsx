/** @jsxRuntime automatic @jsxImportSource react */
import type { CSSProperties } from "react"
import type {
  ClockAgendaEvent,
  ClockAgendaViewProps,
} from "./ClockAgendaView.tsx"
import {
  deriveHeaderDateParts,
  MAX_FORECAST_CHART_HOURS,
  splitClockTimeSegments,
  summarizeForecastPrecipitation,
  summarizeForecastWind,
} from "./clockAgendaForecast.ts"
import {
  CALLOUT_LINE_HEIGHT,
  ForecastCalloutLine,
  getCalloutMarkSize,
} from "./ForecastCalloutLine.tsx"
import {
  ForecastChart,
  getMinimumForecastChartHeight,
} from "./ForecastChart.tsx"
import { ForecastRangeBar } from "./ForecastRangeBar.tsx"
import { getToneRoles } from "./toneRoles.ts"
import {
  buildPanelRootStyle,
  buildWrappingLineStyle,
  countRowsThatFit,
  estimateLineCount,
  fitText,
  fitWrappedText,
  READABLE_FONT_FLOOR_PX,
  resolvePortraitUnit,
} from "./viewStyles.ts"
import { WeatherMark } from "./WeatherMark.tsx"

const EVENT_LINE_HEIGHT = 1.1

/** The event-time column, in em of the row's font. */
const EVENT_TIME_COLUMN_EM = 3.4

const MAX_SUMMARY_LINES = 2

/** The events that finish inside `availableHeight`, in order. */
const selectEventsThatFit = ({
  events,
  availableHeight,
  getRowHeight,
}: {
  events: readonly ClockAgendaEvent[]
  availableHeight: number
  getRowHeight: (event: ClockAgendaEvent) => number
}) =>
  events.reduce<{
    fitting: readonly ClockAgendaEvent[]
    usedHeight: number
    isFull: boolean
  }>(
    (state, event) => {
      const usedHeight =
        state.usedHeight + getRowHeight(event)
      return state.isFull || usedHeight > availableHeight
        ? {
            fitting: state.fitting,
            usedHeight: state.usedHeight,
            isFull: true,
          }
        : {
            fitting: state.fitting.concat(event),
            usedHeight,
            isFull: false,
          }
    },
    { fitting: [], usedHeight: 0, isFull: false },
  )

/**
 * Clock (Agenda) on a portrait panel: the same parts as the landscape
 * forecast layout, stacked at full width. The time leads, then the date, the
 * weather now, any hazards, the hourly chart, and the agenda.
 *
 * The events choose their rows first, down to the chart's smallest readable
 * height, and the chart takes what they leave. So a free day has a tall chart
 * and a busy day has a short one, and the panel is full either way. A summary
 * too long for one line wraps to a second, because the column is narrow.
 */
export const ClockAgendaPortrait = ({
  width,
  height,
  colorMode,
  time,
  date,
  weekdayShort,
  shortDate,
  temperatureText = "",
  conditionText = "",
  forecast,
  events,
}: ClockAgendaViewProps) => {
  const tones = getToneRoles({ colorMode })
  const readableFloor = READABLE_FONT_FLOOR_PX[colorMode]
  const unit = resolvePortraitUnit({ width, height })
  const scale = (fraction: number) =>
    Math.round(unit * fraction)
  const scaleType = (fraction: number) =>
    Math.max(readableFloor, scale(fraction))
  const ruleColor = tones.rule ?? tones.ink
  const ruleThickness = 2

  const paddingHorizontal = Math.round(width * 0.045)
  const contentWidth = width - paddingHorizontal * 2
  const paddingVertical = scale(0.045)
  const blockGap = scale(0.03)

  // `fitText` assumes a narrower glyph than a bold digit, so the time keeps a
  // tenth of the width in hand.
  const fittedTime = fitText({
    baseFontSize: scale(0.27),
    minimumFontSize: readableFloor,
    availableWidth: Math.round(contentWidth * 0.9),
    text: time,
  })
  const { weekdayPill, dateLabel } = deriveHeaderDateParts({
    date,
    weekdayShort,
    shortDate,
  })
  const pillFontSize = scaleType(0.05)
  const pillPaddingVertical = Math.round(pillFontSize * 0.3)
  const pillWidth =
    weekdayPill === "" ? 0 : Math.ceil(pillFontSize * 3.6)
  const dateGap = weekdayPill === "" ? 0 : scale(0.025)
  const dateWidth = contentWidth - pillWidth - dateGap
  const fittedDate = fitWrappedText({
    baseFontSize: scaleType(0.085),
    minimumFontSize: readableFloor,
    availableWidth: dateWidth,
    text: dateLabel,
    maximumLineCount: 1,
  })
  const dateRowGap = scale(0.02)
  const dateRowHeight = Math.max(
    fittedDate.fontSize,
    weekdayPill === ""
      ? 0
      : pillFontSize + pillPaddingVertical * 2,
  )

  // Weather now: the mark and the temperature, with the condition over the
  // day's range beside them.
  const hasTemperature = temperatureText !== ""
  const hasCondition = conditionText !== ""
  const hasWeather =
    hasTemperature || hasCondition || forecast !== undefined
  const nowWidth = Math.round(contentWidth * 0.56)
  const nowGap = scale(0.03)
  const weatherSideWidth = hasTemperature
    ? contentWidth - nowWidth - nowGap
    : contentWidth
  const markSize = scale(0.135)
  const temperatureFontSize = scaleType(0.165)
  const fittedCondition = fitWrappedText({
    baseFontSize: scaleType(0.056),
    minimumFontSize: readableFloor,
    availableWidth: weatherSideWidth,
    text: conditionText,
    maximumLineCount: 2,
  })
  const conditionHeight = hasCondition
    ? Math.ceil(
        fittedCondition.fontSize *
          1.1 *
          fittedCondition.lineCount,
      )
    : 0
  const rangeFontSize = scaleType(0.046)
  const rangeDotRadius = Math.max(5, scale(0.013))
  const rangeGap = hasCondition ? scale(0.018) : 0
  const rangeHeight = forecast
    ? rangeGap + Math.max(rangeFontSize, rangeDotRadius * 2)
    : 0
  const weatherHeight = hasWeather
    ? Math.max(
        hasTemperature
          ? Math.max(markSize, temperatureFontSize)
          : 0,
        conditionHeight + rangeHeight,
      )
    : 0

  const chartHours = (forecast?.hours ?? []).slice(
    0,
    MAX_FORECAST_CHART_HOURS,
  )
  const isChartShown = chartHours.length >= 2
  const chartMaximumHeight = isChartShown ? scale(0.78) : 0

  const headerHeight =
    paddingVertical +
    fittedTime.fontSize +
    dateRowGap +
    dateRowHeight +
    blockGap +
    ruleThickness
  const heightBelowWeather =
    height -
    paddingVertical -
    headerHeight -
    (hasWeather ? blockGap + weatherHeight : 0) -
    (isChartShown ? blockGap : 0)

  const eventFontSize = scaleType(0.054)
  const eventRowGap = scale(0.01)
  const eventPaddingVertical = scale(0.008)
  const eventPaddingHorizontal = scale(0.015)
  const eventMarkerWidth = Math.max(4, scale(0.01))
  const eventTimeWidth = Math.ceil(
    eventFontSize * EVENT_TIME_COLUMN_EM,
  )
  const summaryGap = scale(0.02)
  const summaryWidth =
    contentWidth -
    eventMarkerWidth -
    eventPaddingHorizontal * 2 -
    eventTimeWidth -
    summaryGap
  const getSummaryLineCount = ({
    summary,
  }: ClockAgendaEvent) =>
    estimateLineCount({
      text: summary,
      fontSize: eventFontSize,
      availableWidth: summaryWidth,
      maximumLineCount: MAX_SUMMARY_LINES,
    })
  const agendaChromeHeight =
    blockGap + ruleThickness + eventRowGap
  const getEventRowHeight = (event: ClockAgendaEvent) =>
    eventRowGap +
    eventPaddingVertical * 2 +
    Math.ceil(
      eventFontSize *
        EVENT_LINE_HEIGHT *
        getSummaryLineCount(event),
    )

  // Hazards, each one line at full width.
  const precipitationSummary =
    summarizeForecastPrecipitation(chartHours)
  const windSummary = summarizeForecastWind(chartHours)
  const calloutFontSize = scaleType(0.05)
  const calloutGap = scale(0.018)
  const calloutRowHeight =
    calloutGap +
    Math.max(
      getCalloutMarkSize(calloutFontSize),
      Math.ceil(calloutFontSize * CALLOUT_LINE_HEIGHT),
    )
  const windCallouts = windSummary
    ? [
        {
          key: "wind",
          markCondition: "windy" as const,
          ...windSummary,
        },
      ]
    : []
  const precipitationCallouts = precipitationSummary
    ? [{ key: "precipitation", ...precipitationSummary }]
    : []

  // The chart keeps its precipitation bars only on a panel with room for them
  // beside every hazard line and the first event. A shorter panel says the
  // chance in the hazard line and leaves the height to the curve.
  const chartFontSizes = {
    temperatureFontSize: scaleType(0.05),
    chanceFontSize: scaleType(0.04),
    hourFontSize: scaleType(0.044),
  }
  const getChartMinimumHeight = (
    isPrecipitationShown: boolean,
  ) =>
    isChartShown
      ? Math.max(
          scale(0.36),
          getMinimumForecastChartHeight({
            ...chartFontSizes,
            isPrecipitationShown,
          }),
        )
      : 0
  const firstEventHeight = events
    .slice(0, 1)
    .reduce(
      (total, event) => total + getEventRowHeight(event),
      events.length > 0 ? agendaChromeHeight : 0,
    )
  const isPrecipitationDrawn =
    precipitationSummary !== undefined &&
    heightBelowWeather -
      (windCallouts.length + precipitationCallouts.length) *
        calloutRowHeight -
      firstEventHeight >=
      getChartMinimumHeight(true)
  const chartMinimumHeight = getChartMinimumHeight(
    isPrecipitationDrawn,
  )
  // When only one line fits, it says what the chart does not draw.
  const visibleCallouts = (
    isPrecipitationDrawn
      ? [...windCallouts, ...precipitationCallouts]
      : [...precipitationCallouts, ...windCallouts]
  ).slice(
    0,
    countRowsThatFit({
      availableHeight:
        heightBelowWeather - chartMinimumHeight,
      rowHeight: calloutRowHeight,
    }),
  )
  const heightForChartAndEvents =
    heightBelowWeather -
    visibleCallouts.length * calloutRowHeight

  const { fitting: visibleEvents, usedHeight: rowsHeight } =
    selectEventsThatFit({
      events,
      availableHeight:
        heightForChartAndEvents -
        chartMinimumHeight -
        agendaChromeHeight,
      getRowHeight: getEventRowHeight,
    })
  const hasVisibleEvents = visibleEvents.length > 0
  const chartHeight = Math.max(
    chartMinimumHeight,
    Math.min(
      chartMaximumHeight,
      heightForChartAndEvents -
        (hasVisibleEvents
          ? agendaChromeHeight + rowsHeight
          : 0),
    ),
  )

  const ruleStyle: CSSProperties = {
    display: "flex",
    width: contentWidth,
    height: ruleThickness,
    flexShrink: 0,
    backgroundColor: ruleColor,
    marginTop: blockGap,
  }

  return (
    <div
      style={{
        ...buildPanelRootStyle({
          width,
          height,
          colorMode,
        }),
        justifyContent: hasVisibleEvents
          ? "flex-start"
          : "center",
        paddingTop: paddingVertical,
        paddingBottom: paddingVertical,
        paddingLeft: paddingHorizontal,
        paddingRight: paddingHorizontal,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "row",
          alignItems: "baseline",
          fontSize: fittedTime.fontSize,
          letterSpacing: fittedTime.letterSpacing,
          fontWeight: 700,
          lineHeight: 1,
          whiteSpace: "nowrap",
          color: tones.anchor,
        }}
      >
        {splitClockTimeSegments(time).map((segment) => (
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
          height: dateRowHeight,
          marginTop: dateRowGap,
        }}
      >
        {weekdayPill === "" ? null : (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              paddingLeft: Math.round(pillFontSize * 0.6),
              paddingRight: Math.round(pillFontSize * 0.6),
              paddingTop: pillPaddingVertical,
              paddingBottom: pillPaddingVertical,
              borderRadius: Math.round(pillFontSize * 0.45),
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
        )}
        <div
          style={{
            ...buildWrappingLineStyle({
              fontSize: fittedDate.fontSize,
              letterSpacing: 0,
              lineHeight: 1,
              lineCount: 1,
            }),
            maxWidth: dateWidth,
            color: tones.secondaryText,
            marginLeft: dateGap,
          }}
        >
          {dateLabel}
        </div>
      </div>

      <div style={ruleStyle} />

      {hasWeather ? (
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            width: contentWidth,
            height: weatherHeight,
            flexShrink: 0,
            marginTop: blockGap,
          }}
        >
          {hasTemperature ? (
            <div
              style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                width: nowWidth,
                marginRight: nowGap,
              }}
            >
              {forecast?.condition ? (
                <WeatherMark
                  condition={forecast.condition}
                  size={markSize}
                  color={tones.ink}
                  strokeWidth={2.1}
                />
              ) : null}
              <div
                style={{
                  display: "flex",
                  fontSize: temperatureFontSize,
                  fontWeight: 700,
                  lineHeight: 1,
                  whiteSpace: "nowrap",
                  color: tones.anchor,
                  marginLeft: forecast?.condition
                    ? scale(0.02)
                    : 0,
                }}
              >
                {temperatureText}
              </div>
            </div>
          ) : null}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              width: weatherSideWidth,
            }}
          >
            {hasCondition ? (
              <div
                style={{
                  ...buildWrappingLineStyle({
                    fontSize: fittedCondition.fontSize,
                    letterSpacing: 0,
                    lineHeight: 1.1,
                    lineCount: fittedCondition.lineCount,
                  }),
                  color: tones.secondaryText,
                }}
              >
                {conditionText}
              </div>
            ) : null}
            {forecast ? (
              <ForecastRangeBar
                colorMode={colorMode}
                forecast={forecast}
                trackWidth={Math.max(
                  32,
                  weatherSideWidth -
                    16 -
                    Math.ceil(rangeFontSize * 4.3),
                )}
                trackHeight={Math.max(6, scale(0.016))}
                dotRadius={rangeDotRadius}
                fontSize={rangeFontSize}
                marginTop={rangeGap}
              />
            ) : null}
          </div>
        </div>
      ) : null}

      {visibleCallouts.map(({ key, ...callout }) => (
        <ForecastCalloutLine
          key={key}
          colorMode={colorMode}
          callout={callout}
          width={contentWidth}
          fontSize={calloutFontSize}
          marginTop={calloutGap}
        />
      ))}

      {isChartShown ? (
        <div
          style={{
            display: "flex",
            flexShrink: 0,
            marginTop: blockGap,
          }}
        >
          <ForecastChart
            width={contentWidth}
            height={chartHeight}
            colorMode={colorMode}
            hours={chartHours}
            {...chartFontSizes}
            isPrecipitationShown={isPrecipitationDrawn}
            isLabelKeptOffCurve
          />
        </div>
      ) : null}

      {hasVisibleEvents ? (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            width: contentWidth,
          }}
        >
          <div
            style={{
              ...ruleStyle,
              marginBottom: eventRowGap,
            }}
          />
          {visibleEvents.map((event, eventIndex) => (
            <div
              key={`${event.timeText}-${event.summary}`}
              style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "flex-start",
                marginTop: eventRowGap,
                paddingTop: eventPaddingVertical,
                paddingBottom: eventPaddingVertical,
                paddingLeft: eventPaddingHorizontal,
                paddingRight: eventPaddingHorizontal,
                borderLeftWidth: eventMarkerWidth,
                borderLeftStyle: "solid",
                borderLeftColor:
                  eventIndex === 0
                    ? (tones.band ?? tones.ink)
                    : tones.paper,
                ...(eventIndex === 0 && tones.band !== null
                  ? {
                      backgroundColor: tones.band,
                      borderRadius: scale(0.012),
                    }
                  : {}),
              }}
            >
              <div
                style={{
                  display: "flex",
                  width: eventTimeWidth,
                  flexShrink: 0,
                  fontSize: eventFontSize,
                  fontWeight: 700,
                  lineHeight: EVENT_LINE_HEIGHT,
                  whiteSpace: "nowrap",
                  color: tones.label,
                }}
              >
                {event.timeText}
              </div>
              <div
                style={{
                  ...buildWrappingLineStyle({
                    fontSize: eventFontSize,
                    letterSpacing: 0,
                    lineHeight: EVENT_LINE_HEIGHT,
                    lineCount: getSummaryLineCount(event),
                  }),
                  width: summaryWidth,
                  marginLeft: summaryGap,
                  color: tones.ink,
                }}
              >
                {event.summary}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
