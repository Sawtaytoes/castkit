/** @jsxRuntime automatic @jsxImportSource react */
import type { CSSProperties } from "react"
import {
  deriveHeaderDateParts,
  splitClockTimeSegments,
} from "./clockAgendaForecast.ts"
import { NowPlayingGrayColumn } from "./NowPlayingGrayColumn.tsx"
import { NowPlayingPortrait } from "./NowPlayingPortrait.tsx"
import { getToneRoles } from "./toneRoles.ts"
import type { NowPlayingViewProps } from "./viewProps.ts"
import {
  buildPanelRootStyle,
  fitText,
  getIsPortraitPanel,
  getPanelColors,
  READABLE_FONT_FLOOR_PX,
  resolveTypeHeight,
} from "./viewStyles.ts"

/**
 * Now-playing view, dashboard variant — one layout at every panel size.
 *
 * The track title is the visual anchor: it comes first (big and bold), with
 * the artist beneath it and the album third. The artist line is hidden when
 * it is empty or the "—" placeholder (YouTube Music streams often carry no
 * artist). Long lines condense/shrink-to-fit via `fitText` (down to the
 * panel's readable floor) before the ellipsis truncation kicks in.
 *
 * A landscape panel that paints a gray (the four-gray desk panel) gets
 * `NowPlayingGrayColumn` instead: art, time, and date in a gray column, and
 * the track beside it. A portrait panel gets `NowPlayingPortrait`, with the
 * track under the art. Every other panel gets the layout below.
 *
 * The layout: album art beside the title/artist/album block (nudged optically
 * high so it isn't bottom-heavy), and the date + time on one footer strip,
 * pre-formatted server-side. Above the compact size the footer shows the
 * weekday as a pill and the date short ("TUE" "Dec 22"), with the time on the
 * right, because the long date ("Tuesday, December 22") wrapped onto a second
 * line beside the time on an 800x480 panel. There is no "Now Playing / Last
 * Played" banner — the big panel matches the small one (the banner read as
 * clutter on the wall). All text is bold so it survives 1-bit dithering.
 * Inline styles + flexbox only (Satori-safe).
 */
export type NowPlayingDashboardProps =
  NowPlayingViewProps & {
    time: string
    date: string
  }

const ARTIST_PLACEHOLDER = "—"

/** At or below this height the panel keeps the plain one-string footer. */
const COMPACT_PANEL_MAX_HEIGHT = 200

/** Below this width the weekday pill and the date do not fit in the column. */
const GRAY_COLUMN_MIN_WIDTH = 400

export const NowPlayingDashboard = ({
  width,
  height,
  colorMode,
  artist,
  title,
  album,
  time,
  date,
  artworkDataUri,
}: NowPlayingDashboardProps) => {
  const hasArtwork = Boolean(artworkDataUri)
  const trimmedArtist = artist.trim()
  const hasVisibleArtist =
    trimmedArtist !== "" &&
    trimmedArtist !== ARTIST_PLACEHOLDER
  const tones = getToneRoles({ colorMode })
  const isCompactPanel = height <= COMPACT_PANEL_MAX_HEIGHT

  if (getIsPortraitPanel({ width, height })) {
    return (
      <NowPlayingPortrait
        width={width}
        height={height}
        colorMode={colorMode}
        visibleArtist={
          hasVisibleArtist ? trimmedArtist : ""
        }
        title={title}
        album={album}
        time={time}
        date={date}
        artworkDataUri={artworkDataUri}
      />
    )
  }

  // The gray column needs a real gray to fill it and room beside it for the
  // track, so it is for landscape panels above the compact size only.
  if (
    tones.rule !== null &&
    !isCompactPanel &&
    width >= GRAY_COLUMN_MIN_WIDTH &&
    width > height
  ) {
    return (
      <NowPlayingGrayColumn
        width={width}
        height={height}
        colorMode={colorMode}
        visibleArtist={
          hasVisibleArtist ? trimmedArtist : ""
        }
        title={title}
        album={album}
        time={time}
        date={date}
        artworkDataUri={artworkDataUri}
      />
    )
  }
  // Generated playlists (YouTube Music) often cram everything into the
  // title with no artist/album — give the lonely title a second line
  // instead of truncating one long line.
  const titleLineCount = !hasVisibleArtist && !album ? 2 : 1

  const baseTitleFontSize = Math.round(height * 0.16)
  const baseArtistFontSize = Math.round(height * 0.13)
  const baseAlbumFontSize = Math.round(height * 0.11)
  // The long date wraps beside the time on a large panel, so above the
  // compact size the footer uses a weekday pill and a short date instead.
  const { weekdayPill, dateLabel } = isCompactPanel
    ? { weekdayPill: "", dateLabel: date }
    : deriveHeaderDateParts({ date })
  const timeSegments = splitClockTimeSegments(time)
  // The footer is one unbroken line, so its type follows the width on a
  // portrait panel instead of pushing the time off the edge.
  const footerTypeHeight = resolveTypeHeight({
    width,
    height,
  })
  const dateFontSize = Math.round(
    footerTypeHeight * (isCompactPanel ? 0.12 : 0.096),
  )
  const timeFontSize = Math.round(
    footerTypeHeight * (isCompactPanel ? 0.12 : 0.13),
  )
  const pillFontSize = Math.round(footerTypeHeight * 0.05)
  const padding = Math.round(height * 0.06)

  const artworkSide = Math.round(
    height * (colorMode === "spectra6" ? 0.5 : 0.6),
  )
  const artworkToTextGap = Math.round(height * 0.06)
  const solidLineThickness = Math.max(
    2,
    Math.round(height * 0.008),
  )

  const trackTextAvailableWidth =
    width -
    padding * 2 -
    (hasArtwork ? artworkSide + artworkToTextGap : 0)

  // Never shrink a line below the panel's readable floor — past that the view
  // wraps (the lonely-title case raises `titleLineCount`) or ellipsis-clips
  // instead of rendering illegibly small.
  const readableFloor = READABLE_FONT_FLOOR_PX[colorMode]

  const colors = getPanelColors({ colorMode })

  const fittedTitle = fitText({
    baseFontSize: baseTitleFontSize,
    minimumFontSize: Math.min(
      baseTitleFontSize,
      readableFloor,
    ),
    availableWidth: trackTextAvailableWidth,
    text: title,
    lineCount: titleLineCount,
  })
  const titleFontSize = fittedTitle.fontSize
  // The title is the anchor: when a long title shrinks below the artist's
  // base size, the artist/album cap below it so the hierarchy never inverts.
  const fittedArtist = fitText({
    baseFontSize: Math.min(
      baseArtistFontSize,
      Math.round(titleFontSize * 0.85),
    ),
    minimumFontSize: Math.min(
      baseArtistFontSize,
      readableFloor,
    ),
    availableWidth: trackTextAvailableWidth,
    text: artist,
  })
  const fittedAlbum = fitText({
    baseFontSize: Math.min(
      baseAlbumFontSize,
      Math.round(titleFontSize * 0.7),
    ),
    minimumFontSize: Math.min(
      baseAlbumFontSize,
      readableFloor,
    ),
    availableWidth: trackTextAvailableWidth,
    text: album ?? "",
  })

  const rootStyle: CSSProperties = {
    ...buildPanelRootStyle({
      width,
      height,
      colorMode,
    }),
    padding,
  }

  const bodyRowStyle: CSSProperties = {
    display: "flex",
    flexDirection: "row",
    alignItems: "center",
    flexGrow: 1,
    minWidth: 0,
    // The centered body reads bottom-heavy next to the footer strip, so bias
    // the optical center upward a touch.
    paddingBottom: Math.round(height * 0.06),
  }

  const artworkFrameStyle: CSSProperties = {
    display: "flex",
    width: artworkSide,
    height: artworkSide,
    flexShrink: 0,
    border: `${solidLineThickness}px solid ${colors.border.default}`,
  }

  const artworkImageStyle: CSSProperties = {
    width: "100%",
    height: "100%",
    objectFit: "cover",
  }

  const trackColumnStyle: CSSProperties = {
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    flexGrow: 1,
    minWidth: 0,
    marginLeft: hasArtwork ? artworkToTextGap : 0,
  }

  const truncatingLineStyle: CSSProperties = {
    display: "flex",
    maxWidth: "100%",
    overflow: "hidden",
    whiteSpace: "nowrap",
    textOverflow: "ellipsis",
  }

  const titleLineHeight = 1.12
  const titleStyle: CSSProperties =
    titleLineCount > 1
      ? {
          // Wrapping variant: normal white-space across a capped number of
          // lines, clipped at the line boundary.
          display: "flex",
          maxWidth: "100%",
          overflow: "hidden",
          fontSize: titleFontSize,
          letterSpacing: fittedTitle.letterSpacing,
          fontWeight: 700,
          lineHeight: titleLineHeight,
          maxHeight: Math.round(
            titleFontSize *
              titleLineHeight *
              titleLineCount,
          ),
        }
      : {
          ...truncatingLineStyle,
          fontSize: titleFontSize,
          letterSpacing: fittedTitle.letterSpacing,
          fontWeight: 700,
          lineHeight: 1.05,
        }

  const artistStyle: CSSProperties = {
    ...truncatingLineStyle,
    color: tones.secondaryText,
    fontSize: fittedArtist.fontSize,
    letterSpacing: fittedArtist.letterSpacing,
    // Small text dithers away on the 1-bit panel unless it is bold.
    fontWeight: 700,
    lineHeight: 1.1,
    marginTop: Math.round(height * 0.02),
  }

  const albumStyle: CSSProperties = {
    ...truncatingLineStyle,
    color: tones.secondaryText,
    fontSize: fittedAlbum.fontSize,
    letterSpacing: fittedAlbum.letterSpacing,
    fontWeight: 700,
    lineHeight: 1.1,
    marginTop: Math.round(height * 0.015),
  }

  const footerRuleStyle: CSSProperties = {
    display: "flex",
    width: "100%",
    height: solidLineThickness,
    backgroundColor: colors.border.default,
  }

  const footerRowStyle: CSSProperties = {
    display: "flex",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: Math.round(height * 0.02),
  }

  const footerDateGroupStyle: CSSProperties = {
    display: "flex",
    flexDirection: "row",
    alignItems: "center",
  }

  const pillStyle: CSSProperties = {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    paddingLeft: Math.round(pillFontSize * 0.6),
    paddingRight: Math.round(pillFontSize * 0.6),
    paddingTop: Math.round(pillFontSize * 0.33),
    paddingBottom: Math.round(pillFontSize * 0.33),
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
    fontSize: dateFontSize,
    fontWeight: 700,
    lineHeight: 1,
    whiteSpace: "nowrap",
    color: isCompactPanel ? undefined : tones.secondaryText,
    marginLeft:
      weekdayPill === "" ? 0 : Math.round(width * 0.018),
  }

  const timeStyle: CSSProperties = {
    display: "flex",
    flexDirection: "row",
    alignItems: "baseline",
    fontSize: timeFontSize,
    fontWeight: 700,
    lineHeight: 1,
    whiteSpace: "nowrap",
  }

  return (
    <div style={rootStyle}>
      <div style={bodyRowStyle}>
        {hasArtwork ? (
          <div style={artworkFrameStyle}>
            <img
              alt=""
              src={artworkDataUri}
              style={artworkImageStyle}
            />
          </div>
        ) : null}

        <div style={trackColumnStyle}>
          <div style={titleStyle}>{title}</div>
          {hasVisibleArtist ? (
            <div style={artistStyle}>{artist}</div>
          ) : null}
          {album ? (
            <div style={albumStyle}>{album}</div>
          ) : null}
        </div>
      </div>

      <div style={footerRuleStyle} />

      <div style={footerRowStyle}>
        <div style={footerDateGroupStyle}>
          {weekdayPill === "" ? null : (
            <div style={pillStyle}>{weekdayPill}</div>
          )}
          <div style={dateStyle}>{dateLabel}</div>
        </div>
        <div style={timeStyle}>
          {isCompactPanel
            ? time
            : timeSegments.map((segment) => (
                <span
                  key={segment.role}
                  style={{
                    color: segment.isSecondary
                      ? tones.secondaryText
                      : tones.ink,
                  }}
                >
                  {segment.text}
                </span>
              ))}
        </div>
      </div>
    </div>
  )
}
