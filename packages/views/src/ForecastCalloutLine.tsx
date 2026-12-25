/** @jsxRuntime automatic @jsxImportSource react */
import type { WEATHER_MARK_SHAPES } from "@castkit/shared/viewData/weatherMarks"
import { fitForecastCallout } from "./clockAgendaForecast.ts"
import { getToneRoles } from "./toneRoles.ts"
import type { ViewColorMode } from "./viewProps.ts"
import { READABLE_FONT_FLOOR_PX } from "./viewStyles.ts"
import { WeatherMark } from "./WeatherMark.tsx"

/** The line's height, in em, for a view that counts how many lines fit. */
export const CALLOUT_LINE_HEIGHT = 1.15

/** The mark beside a callout, for the same count. */
export const getCalloutMarkSize = (fontSize: number) =>
  Math.round(fontSize * 1.15)

/** One forecast hazard on one line: "Rain 100% · 5a", "Gusts 45 mph · 3p". */
export const ForecastCalloutLine = ({
  colorMode,
  callout,
  width,
  fontSize,
  marginTop,
}: {
  colorMode: ViewColorMode
  callout: {
    markCondition: keyof typeof WEATHER_MARK_SHAPES
    text: string
    shortText: string
    hourText: string
  }
  width: number
  fontSize: number
  marginTop: number
}) => {
  const tones = getToneRoles({ colorMode })
  const markSize = getCalloutMarkSize(fontSize)
  const textWidth = width - markSize - 8
  const fittedCallout = fitForecastCallout({
    text: callout.text,
    shortText: callout.shortText,
    hourText: callout.hourText,
    availableWidth: textWidth,
    baseFontSize: fontSize,
    minimumFontSize: READABLE_FONT_FLOOR_PX[colorMode],
  })

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        marginTop,
        maxWidth: width,
      }}
    >
      <WeatherMark
        condition={callout.markCondition}
        size={markSize}
        color={tones.ink}
        strokeWidth={2.4}
      />
      <div
        style={{
          display: "flex",
          fontSize: fittedCallout.fontSize,
          letterSpacing: fittedCallout.letterSpacing,
          fontWeight: 700,
          lineHeight: CALLOUT_LINE_HEIGHT,
          whiteSpace: "nowrap",
          overflow: "hidden",
          maxWidth: textWidth,
          color: tones.ink,
          marginLeft: 8,
        }}
      >
        {fittedCallout.text}
        {fittedCallout.hourText !== undefined ? (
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
}
