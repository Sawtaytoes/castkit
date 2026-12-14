/** @jsxRuntime automatic @jsxImportSource react */
import type { CSSProperties } from "react"
import type { ClockAgendaEvent } from "./ClockAgendaView.tsx"
import { getToneRoles } from "./toneRoles.ts"
import type { PanelViewProps } from "./viewProps.ts"
import {
  buildPanelRootStyle,
  countRowsThatFit,
  fitText,
  READABLE_FONT_FLOOR_PX,
} from "./viewStyles.ts"

/**
 * The day's upcoming events, with NO clock. This is the whole point of the
 * view: `ClockAgendaView` shows a time, so it must be re-rendered every minute
 * to stay honest, and a full ePaper refresh on a 7.3" E Ink Spectra 6 panel takes ~28
 * seconds — a per-minute repaint there is a panel that is essentially always
 * flashing. Dropping the time makes the render valid until the agenda data
 * itself changes, so this view repaints only when Home Assistant pushes new
 * events or the view is selected. See docs/decisions/ for the record that
 * supersedes the kitchen "no clock views" rule.
 *
 * Because events are the content rather than a footnote under a big clock,
 * they get the panel: a date header, then the event rows at a size that reads
 * from across a room. Every string (the date, and each event's `timeText`)
 * arrives pre-formatted so the view stays a pure function of its props; all
 * text is bold to survive 1-bit dithering. Inline styles + flexbox only
 * (Satori-safe). Event rows reuse `ClockAgendaEvent` so both agenda views
 * speak the same shape.
 *
 * Like `ClockAgendaView`, it draws only the rows that FINISH on the panel. It
 * is handed more events than a short panel can hold and drops the least
 * imminent ones rather than letting them run off the bottom edge; they arrive
 * on a later repaint as the earlier events start and leave the list.
 */
/** Every event row is `fontSize × this`, matching the rows' `lineHeight`. */
const EVENT_LINE_HEIGHT = 1.1

export type AgendaViewProps = PanelViewProps & {
  date: string
  temperatureText?: string
  conditionText?: string
  /** Upcoming events, already sorted; the view trims them to what fits. */
  events: readonly ClockAgendaEvent[]
  /** Shown when there is nothing left today, e.g. "Nothing else today". */
  emptyText: string
}

export const AgendaView = ({
  width,
  height,
  colorMode,
  date,
  temperatureText,
  conditionText,
  events,
  emptyText,
}: AgendaViewProps) => {
  const tones = getToneRoles({ colorMode })
  const hasTemperature =
    temperatureText !== undefined && temperatureText !== ""
  const hasCondition =
    conditionText !== undefined && conditionText !== ""
  const hasWeather = hasTemperature || hasCondition
  const hasEvents = events.length > 0

  const horizontalPadding = Math.round(width * 0.04)
  const availableWidth = width - horizontalPadding * 2
  const readableFloor = READABLE_FONT_FLOOR_PX[colorMode]

  // The date is the anchor here (the clock views' role), so it gets the
  // headline treatment — fitted so a long "Wednesday, September 24" still sits
  // on one line.
  const fittedDate = fitText({
    baseFontSize: Math.round(height * 0.13),
    minimumFontSize: readableFloor,
    availableWidth,
    text: date,
  })

  const weatherFontSize = Math.round(height * 0.075)
  const eventFontSize = Math.max(
    readableFloor,
    Math.round(height * 0.075),
  )
  const emptyFontSize = Math.round(height * 0.09)
  // Wide enough for the longest time string a row can carry ("12:30 PM"), or
  // it wraps onto a second line and knocks the whole row out of alignment.
  const eventTimeColumnWidth = Math.round(width * 0.26)
  const eventGutterWidth = Math.round(width * 0.02)

  // Named once so the layout maths and the style objects below can never
  // disagree about the rhythm.
  const topPadding = Math.round(height * 0.06)
  const weatherGap = Math.round(height * 0.025)
  const agendaGap = Math.round(height * 0.06)
  const eventRowGap = Math.round(height * 0.03)
  // Held back from the row budget, for the same reason as ClockAgendaView: a
  // row that ends on the last pixel row reads as clipped even when it is not.
  const bottomBreathingRoom = Math.round(height * 0.02)

  // What sits above the rows, so they get exactly the height that is left. The
  // date and weather lines are `lineHeight: 1`, so their ink height is their
  // font size.
  const headerHeight =
    topPadding +
    fittedDate.fontSize +
    (hasWeather ? weatherGap + weatherFontSize : 0) +
    agendaGap
  const eventRowHeight =
    eventRowGap +
    Math.ceil(eventFontSize * EVENT_LINE_HEIGHT)

  const visibleEvents = events.slice(
    0,
    countRowsThatFit({
      availableHeight:
        height - headerHeight - bottomBreathingRoom,
      rowHeight: eventRowHeight,
    }),
  )
  const hasVisibleEvents = visibleEvents.length > 0

  const rootStyle: CSSProperties = {
    ...buildPanelRootStyle({
      width,
      height,
      colorMode,
    }),
    alignItems: "flex-start",
    justifyContent: "flex-start",
    paddingTop: topPadding,
    paddingLeft: horizontalPadding,
    paddingRight: horizontalPadding,
  }

  const dateStyle: CSSProperties = {
    display: "flex",
    fontSize: fittedDate.fontSize,
    letterSpacing: fittedDate.letterSpacing,
    fontWeight: 700,
    lineHeight: 1,
    whiteSpace: "nowrap",
    color: tones.anchor,
  }

  const weatherRowStyle: CSSProperties = {
    display: "flex",
    flexDirection: "row",
    alignItems: "baseline",
    marginTop: weatherGap,
  }

  const temperatureStyle: CSSProperties = {
    display: "flex",
    fontSize: weatherFontSize,
    fontWeight: 700,
    lineHeight: 1,
  }

  const conditionStyle: CSSProperties = {
    display: "flex",
    fontSize: weatherFontSize,
    fontWeight: 700,
    lineHeight: 1,
    whiteSpace: "nowrap",
    marginLeft: Math.round(width * 0.025),
    color: tones.secondaryText,
  }

  const agendaBlockStyle: CSSProperties = {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    marginTop: agendaGap,
  }

  // A definite row width is what gives the summary something to shrink
  // against; without it the row sizes to its content and never truncates.
  const eventRowStyle: CSSProperties = {
    display: "flex",
    flexDirection: "row",
    alignItems: "baseline",
    width: availableWidth,
    marginTop: eventRowGap,
  }

  // flexShrink 0 + nowrap keeps the time on one line; without both, "12:30 PM"
  // wraps and the row's baseline alignment breaks.
  const eventTimeStyle: CSSProperties = {
    display: "flex",
    fontSize: eventFontSize,
    fontWeight: 700,
    lineHeight: 1.1,
    whiteSpace: "nowrap",
    color: tones.label,
    width: eventTimeColumnWidth,
    flexShrink: 0,
  }

  // Summaries never wrap (one row each), so cap each to the row's remaining
  // width and ellipsis-truncate. `minWidth: 0` is load-bearing: a flex child
  // defaults to `min-width: auto`, which refuses to shrink below the intrinsic
  // width of its nowrap text — so without it the summary blows past maxWidth
  // and is clipped by the panel edge with no ellipsis at all.
  const eventSummaryStyle: CSSProperties = {
    // `block`, NOT `flex`: text-overflow only applies to a block container.
    // As a flex box the text becomes an anonymous flex item and Chromium
    // silently ignores the ellipsis, letting the summary run off the panel.
    display: "block",
    fontSize: eventFontSize,
    fontWeight: 700,
    lineHeight: 1.1,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    minWidth: 0,
    maxWidth:
      availableWidth -
      eventTimeColumnWidth -
      eventGutterWidth,
    marginLeft: eventGutterWidth,
  }

  const emptyStyle: CSSProperties = {
    display: "flex",
    fontSize: emptyFontSize,
    fontWeight: 700,
    lineHeight: 1.2,
    marginTop: Math.round(height * 0.08),
  }

  return (
    <div style={rootStyle}>
      <div style={dateStyle}>{date}</div>

      {hasWeather ? (
        <div style={weatherRowStyle}>
          {hasTemperature ? (
            <div style={temperatureStyle}>
              {temperatureText}
            </div>
          ) : null}
          {hasCondition ? (
            <div style={conditionStyle}>
              {conditionText}
            </div>
          ) : null}
        </div>
      ) : null}

      {hasVisibleEvents ? (
        <div style={agendaBlockStyle}>
          {visibleEvents.map((event) => (
            <div
              key={`${event.timeText}-${event.summary}`}
              style={eventRowStyle}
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
      ) : null}

      {/* Only a genuinely free day says so. A panel too short to finish even
          one row has events — it just cannot draw them — and "Nothing else
          today" there would be a lie. */}
      {hasEvents ? null : (
        <div style={emptyStyle}>{emptyText}</div>
      )}
    </div>
  )
}
