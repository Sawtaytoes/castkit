/** @jsxRuntime automatic @jsxImportSource react */
import type { CSSProperties } from "react"
import {
  deriveHeaderDateParts,
  splitClockTimeSegments,
} from "./clockAgendaForecast.ts"
import { getToneRoles } from "./toneRoles.ts"
import type { NowPlayingViewProps } from "./viewProps.ts"
import {
  buildPanelRootStyle,
  fitText,
  READABLE_FONT_FLOOR_PX,
  resolveTypeHeight,
} from "./viewStyles.ts"

/**
 * Now-playing dashboard on a landscape panel that paints a gray: a gray column
 * down the left edge holds the album art, with the time and the date under it,
 * and the track takes the white side at full size.
 *
 * The owner picked this layout from served mockups on 2026-12-22 for the
 * 800x480 four-gray desk panel, over a clock header and a one-line footer. The
 * column is the `rule` tone, which is the lightest real gray the panel paints,
 * so it lands exactly on a level and never dithers. Black text on it stays
 * legible at the column's sizes; the clock's colon and a/p take the secondary
 * gray, as on the Clock (Agenda) header.
 *
 * A short gray rule sets the album apart from the title and the artist, and
 * the album is regular weight in ink (owner's pick, 2026-12-22). With art,
 * the title and artist center on the cover's height, and the album moves down
 * beside the clock, so the paper side has the same two rows as the column.
 *
 * Artist and album may wrap to two lines each before truncating, and the
 * title may wrap to two (three when it is the only line), so a long credit
 * such as "Koji Kondo/Kozue Ishikawa" is read whole. Text that needs still
 * more lines ends with an ellipsis.
 */
export type NowPlayingGrayColumnProps = Omit<
  NowPlayingViewProps,
  "artist" | "isPlaying"
> & {
  /** The track's artist, already blank when it is a placeholder. */
  visibleArtist: string
  time: string
  date: string
}

const TITLE_LINE_HEIGHT = 1.06
const ARTIST_LINE_HEIGHT = 1.14
const ALBUM_LINE_HEIGHT = 1.18

const buildWrappingLineStyle = ({
  fontSize,
  letterSpacing,
  lineHeight,
  lineCount,
}: {
  fontSize: number
  letterSpacing: number
  lineHeight: number
  lineCount: number
}): CSSProperties => ({
  // Satori and the browser both end a clamped line with an ellipsis only in
  // the -webkit-box form, so a cut name never reads as a shorter real one.
  display: "-webkit-box",
  WebkitBoxOrient: "vertical",
  WebkitLineClamp: lineCount,
  maxWidth: "100%",
  overflow: "hidden",
  // A word longer than a line breaks instead of running off the panel.
  overflowWrap: "break-word",
  fontSize,
  letterSpacing,
  fontWeight: 700,
  lineHeight,
})

/** The gray-column layout `NowPlayingDashboard` draws on landscape gray panels. */
export const NowPlayingGrayColumn = ({
  width,
  height,
  colorMode,
  visibleArtist,
  title,
  album,
  time,
  date,
  artworkDataUri,
}: NowPlayingGrayColumnProps) => {
  const tones = getToneRoles({ colorMode })
  const columnFill = tones.rule ?? tones.paper
  const readableFloor = READABLE_FONT_FLOOR_PX[colorMode]
  const typeHeight = resolveTypeHeight({ width, height })
  const hasArtwork = Boolean(artworkDataUri)
  const hasArtist = visibleArtist !== ""
  const hasAlbum = album !== undefined && album !== ""

  const columnWidth = Math.round(width * 0.425)
  const columnPaddingVertical = Math.round(height * 0.058)
  const columnPaddingHorizontal = Math.round(width * 0.04)
  const columnInnerWidth =
    columnWidth - columnPaddingHorizontal * 2
  const artworkSide = Math.min(
    columnInnerWidth,
    Math.round(height * 0.575),
  )

  const fittedTime = fitText({
    baseFontSize: Math.round(typeHeight * 0.146),
    minimumFontSize: readableFloor,
    availableWidth: columnInnerWidth,
    text: time,
  })
  const timeSegments = splitClockTimeSegments(time)
  const { weekdayPill, dateLabel } = deriveHeaderDateParts({
    date,
  })
  const pillFontSize = Math.max(
    readableFloor,
    Math.round(typeHeight * 0.046),
  )
  const dateFontSize = Math.max(
    readableFloor,
    Math.round(typeHeight * 0.071),
  )
  const dateGap = Math.round(width * 0.018)
  const pillPaddingHorizontal = Math.round(
    pillFontSize * 0.6,
  )
  // The weekday pill's own width, estimated the way `fitText` estimates a line:
  // three letters, 0.08em tracking, and its side padding.
  const pillWidth =
    weekdayPill === ""
      ? 0
      : Math.ceil(
          pillFontSize * (0.52 + 0.08) * weekdayPill.length,
        ) +
        pillPaddingHorizontal * 2 +
        dateGap
  const fittedDate = fitText({
    baseFontSize: dateFontSize,
    minimumFontSize: readableFloor,
    availableWidth: columnInnerWidth - pillWidth,
    text: dateLabel,
  })

  const trackPaddingVertical = columnPaddingVertical
  const trackPaddingHorizontal = Math.round(width * 0.038)
  const trackTextWidth =
    width - columnWidth - trackPaddingHorizontal * 2
  const titleLineCount = !hasArtist && !hasAlbum ? 3 : 2

  const baseTitleFontSize = Math.max(
    readableFloor,
    Math.round(typeHeight * 0.117),
  )
  const fittedTitle = fitText({
    baseFontSize: baseTitleFontSize,
    minimumFontSize: readableFloor,
    availableWidth: trackTextWidth,
    text: title,
    lineCount: titleLineCount,
  })
  // The title is the anchor: when a long title shrinks, the artist and album
  // shrink with it so the hierarchy never inverts.
  const baseArtistFontSize = Math.max(
    readableFloor,
    Math.min(
      Math.round(typeHeight * 0.067),
      Math.round(fittedTitle.fontSize * 0.7),
    ),
  )
  const fittedArtist = fitText({
    baseFontSize: baseArtistFontSize,
    minimumFontSize: readableFloor,
    availableWidth: trackTextWidth,
    text: visibleArtist,
    lineCount: 2,
  })
  const baseAlbumFontSize = Math.max(
    readableFloor,
    Math.min(
      Math.round(typeHeight * 0.052),
      Math.round(fittedTitle.fontSize * 0.55),
    ),
  )
  const fittedAlbum = fitText({
    baseFontSize: baseAlbumFontSize,
    minimumFontSize: readableFloor,
    availableWidth: trackTextWidth,
    text: album ?? "",
    lineCount: 2,
  })

  const albumGap = Math.round(height * 0.033)
  const dateRowGap = Math.round(height * 0.025)
  const pillPaddingVertical = Math.round(
    pillFontSize * 0.33,
  )
  // The clock block's height (time line, gap, date row) and where it starts,
  // so the album's row can span exactly the same band and center on it.
  const clockBlockHeight =
    fittedTime.fontSize +
    dateRowGap +
    Math.max(
      pillFontSize + pillPaddingVertical * 2,
      fittedDate.fontSize,
    )
  const clockBandGap = Math.max(
    0,
    height -
      columnPaddingVertical * 2 -
      artworkSide -
      clockBlockHeight,
  )
  const albumRuleThickness = Math.max(
    2,
    Math.round(height * 0.006),
  )

  const rootStyle: CSSProperties = {
    ...buildPanelRootStyle({
      width,
      height,
      colorMode,
    }),
    flexDirection: "row",
    backgroundColor: tones.paper,
    color: tones.ink,
  }

  const columnStyle: CSSProperties = {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: hasArtwork ? "space-between" : "center",
    width: columnWidth,
    height,
    flexShrink: 0,
    backgroundColor: columnFill,
    paddingTop: columnPaddingVertical,
    paddingBottom: columnPaddingVertical,
    paddingLeft: columnPaddingHorizontal,
    paddingRight: columnPaddingHorizontal,
    boxSizing: "border-box",
  }

  const artworkFrameStyle: CSSProperties = {
    display: "flex",
    width: artworkSide,
    height: artworkSide,
    flexShrink: 0,
  }

  const artworkImageStyle: CSSProperties = {
    width: "100%",
    height: "100%",
    objectFit: "cover",
  }

  const clockBlockStyle: CSSProperties = {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
  }

  const timeStyle: CSSProperties = {
    display: "flex",
    flexDirection: "row",
    alignItems: "baseline",
    fontSize: fittedTime.fontSize,
    letterSpacing: fittedTime.letterSpacing,
    fontWeight: 700,
    lineHeight: 1,
    whiteSpace: "nowrap",
    color: tones.anchor,
  }

  const dateRowStyle: CSSProperties = {
    display: "flex",
    flexDirection: "row",
    alignItems: "center",
    marginTop: dateRowGap,
  }

  const pillStyle: CSSProperties = {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    paddingLeft: pillPaddingHorizontal,
    paddingRight: pillPaddingHorizontal,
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
  }

  const dateStyle: CSSProperties = {
    display: "flex",
    fontSize: fittedDate.fontSize,
    letterSpacing: fittedDate.letterSpacing,
    fontWeight: 700,
    lineHeight: 1,
    whiteSpace: "nowrap",
    color: tones.ink,
    marginLeft: weekdayPill === "" ? 0 : dateGap,
  }

  const trackColumnStyle: CSSProperties = {
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    flexGrow: 1,
    minWidth: 0,
    paddingTop: trackPaddingVertical,
    paddingBottom: trackPaddingVertical,
    paddingLeft: trackPaddingHorizontal,
    paddingRight: trackPaddingHorizontal,
    boxSizing: "border-box",
  }

  // With art, the track splits into two rows that match the gray column:
  // title and artist centered on the cover's height, and the album centered
  // on the clock and date beside it (owner's picks, 2026-12-22).
  const coverRowStyle: CSSProperties = {
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    height: artworkSide,
    flexShrink: 0,
  }

  const clockRowStyle: CSSProperties = {
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    flexGrow: 1,
    minHeight: 0,
    paddingTop: clockBandGap,
  }

  const titleStyle: CSSProperties = {
    ...buildWrappingLineStyle({
      fontSize: fittedTitle.fontSize,
      letterSpacing: fittedTitle.letterSpacing,
      lineHeight: TITLE_LINE_HEIGHT,
      lineCount: titleLineCount,
    }),
    color: tones.ink,
  }

  const artistStyle: CSSProperties = {
    ...buildWrappingLineStyle({
      fontSize: fittedArtist.fontSize,
      letterSpacing: fittedArtist.letterSpacing,
      lineHeight: ARTIST_LINE_HEIGHT,
      lineCount: 2,
    }),
    color: tones.secondaryText,
    marginTop: Math.round(height * 0.025),
  }

  const albumStyle: CSSProperties = {
    ...buildWrappingLineStyle({
      fontSize: fittedAlbum.fontSize,
      letterSpacing: fittedAlbum.letterSpacing,
      lineHeight: ALBUM_LINE_HEIGHT,
      lineCount: 2,
    }),
    // Regular weight in ink, against the bold gray artist: the album reads
    // as its own line instead of a third line of credits. Crisp threshold
    // quantizing keeps the thinner strokes whole.
    fontWeight: 400,
    color: tones.ink,
    marginTop: albumGap,
  }

  const albumRuleStyle: CSSProperties = {
    display: "flex",
    width: Math.round(width * 0.09),
    height: albumRuleThickness,
    backgroundColor: columnFill,
    marginTop: hasArtwork ? 0 : Math.round(height * 0.046),
  }

  return (
    <div style={rootStyle}>
      <div style={columnStyle}>
        {hasArtwork ? (
          <div style={artworkFrameStyle}>
            <img
              alt=""
              src={artworkDataUri}
              style={artworkImageStyle}
            />
          </div>
        ) : null}

        <div style={clockBlockStyle}>
          <div style={timeStyle}>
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
          <div style={dateRowStyle}>
            {weekdayPill === "" ? null : (
              <div style={pillStyle}>{weekdayPill}</div>
            )}
            <div style={dateStyle}>{dateLabel}</div>
          </div>
        </div>
      </div>

      {hasArtwork ? (
        <div
          style={{
            ...trackColumnStyle,
            justifyContent: "flex-start",
            paddingTop: columnPaddingVertical,
            paddingBottom: columnPaddingVertical,
          }}
        >
          <div style={coverRowStyle}>
            <div style={titleStyle}>{title}</div>
            {hasArtist ? (
              <div style={artistStyle}>{visibleArtist}</div>
            ) : null}
          </div>
          <div style={clockRowStyle}>
            {hasAlbum ? (
              <div style={albumRuleStyle} />
            ) : null}
            {hasAlbum ? (
              <div style={albumStyle}>{album}</div>
            ) : null}
          </div>
        </div>
      ) : (
        <div style={trackColumnStyle}>
          <div style={titleStyle}>{title}</div>
          {hasArtist ? (
            <div style={artistStyle}>{visibleArtist}</div>
          ) : null}
          {hasAlbum ? <div style={albumRuleStyle} /> : null}
          {hasAlbum ? (
            <div style={albumStyle}>{album}</div>
          ) : null}
        </div>
      )}
    </div>
  )
}
