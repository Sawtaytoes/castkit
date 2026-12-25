/** @jsxRuntime automatic @jsxImportSource react */
import type { ClockAgendaForecast } from "./clockAgendaForecast.ts"
import { getToneRoles } from "./toneRoles.ts"
import type { ViewColorMode } from "./viewProps.ts"

/** The day's low and high with a dot where the current temperature sits. */
export const ForecastRangeBar = ({
  colorMode,
  forecast,
  trackWidth,
  trackHeight,
  dotRadius,
  fontSize,
  marginTop,
}: {
  colorMode: ViewColorMode
  forecast: ClockAgendaForecast
  trackWidth: number
  trackHeight: number
  dotRadius: number
  fontSize: number
  marginTop: number
}) => {
  const tones = getToneRoles({ colorMode })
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
  const dotLeft = Math.round(
    clampedRangeFraction *
      Math.max(0, trackWidth - dotRadius * 2),
  )

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        marginTop,
      }}
    >
      <div
        style={{
          display: "flex",
          fontSize,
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
          width: trackWidth,
          height: dotRadius * 2,
          marginLeft: 8,
          marginRight: 8,
        }}
      >
        <div
          style={{
            display: "flex",
            width: trackWidth,
            height: trackHeight,
            borderRadius: trackHeight,
            backgroundColor: tones.rule ?? tones.ink,
          }}
        />
        <div
          style={{
            display: "flex",
            position: "absolute",
            left: dotLeft,
            top: 0,
            width: dotRadius * 2,
            height: dotRadius * 2,
            borderRadius: dotRadius * 2,
            backgroundColor: tones.ink,
          }}
        />
      </div>
      <div
        style={{
          display: "flex",
          fontSize,
          fontWeight: 700,
          lineHeight: 1,
          whiteSpace: "nowrap",
          color: tones.ink,
        }}
      >
        {forecast.highText}
      </div>
    </div>
  )
}
