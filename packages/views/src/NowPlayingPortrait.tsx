/** @jsxRuntime automatic @jsxImportSource react */
import type { CSSProperties } from "react"
import {
  deriveHeaderDateParts,
  splitClockTimeSegments,
} from "./clockAgendaForecast.ts"
import type { NowPlayingGrayColumnProps } from "./NowPlayingGrayColumn.tsx"
import { getToneRoles } from "./toneRoles.ts"
import {
  buildPanelRootStyle,
  buildWrappingLineStyle,
  estimateBoldTextWidthEm,
  fitText,
  fitWrappedText,
  READABLE_FONT_FLOOR_PX,
  resolvePortraitUnit,
} from "./viewStyles.ts"

const TITLE_LINE_HEIGHT = 1.06
const ARTIST_LINE_HEIGHT = 1.14
const ALBUM_LINE_HEIGHT = 1.18

/**
 * Now-playing dashboard on a portrait panel: `NowPlayingGrayColumn` turned on
 * its end. A band across the top holds the album art with the time and the
 * date under it, and the title, artist, and album take the paper below at the
 * panel's full width.
 *
 * The band is the `rule` gray. A panel with no gray for it (black and white,
 * Spectra 6) keeps the band on paper and draws a line under it instead.
 *
 * The track reserves the height of the lines it wraps to, and the art takes
 * what is left up to its usual size. So a long title makes the cover
 * smaller; it never pushes the album off the panel.
 */
export const NowPlayingPortrait = ({
  width,
  height,
  colorMode,
  visibleArtist,
  title,
  album = "",
  time,
  date,
  artworkDataUri,
}: NowPlayingGrayColumnProps) => {
  const tones = getToneRoles({ colorMode })
  const readableFloor = READABLE_FONT_FLOOR_PX[colorMode]
  const unit = resolvePortraitUnit({ width, height })
  const scale = (fraction: number) =>
    Math.round(unit * fraction)
  const scaleType = (fraction: number) =>
    Math.max(readableFloor, scale(fraction))
  const hasArtwork = Boolean(artworkDataUri)
  const hasArtist = visibleArtist !== ""
  const hasAlbum = album !== ""

  const paddingHorizontal = Math.round(width * 0.045)
  const paddingVertical = scale(0.05)
  const contentWidth = width - paddingHorizontal * 2

  // The clock line: the time on the left, the weekday and date on the right.
  const fittedTime = fitText({
    baseFontSize: scaleType(0.125),
    minimumFontSize: readableFloor,
    availableWidth: Math.round(contentWidth * 0.46),
    text: time,
  })
  const { weekdayPill, dateLabel } = deriveHeaderDateParts({
    date,
  })
  const pillFontSize = scaleType(0.044)
  const pillPaddingVertical = Math.round(
    pillFontSize * 0.33,
  )
  const pillWidth =
    weekdayPill === "" ? 0 : Math.ceil(pillFontSize * 3.6)
  const dateGap = weekdayPill === "" ? 0 : scale(0.022)
  // The date takes what the time and the weekday leave of the line.
  const dateWidth =
    contentWidth -
    Math.ceil(
      estimateBoldTextWidthEm(time) * fittedTime.fontSize,
    ) -
    scale(0.03) -
    pillWidth -
    dateGap
  const fittedDate = fitWrappedText({
    baseFontSize: scaleType(0.07),
    minimumFontSize: readableFloor,
    availableWidth: dateWidth,
    text: dateLabel,
    maximumLineCount: 1,
  })
  const clockLineHeight = Math.max(
    fittedTime.fontSize,
    pillFontSize + pillPaddingVertical * 2,
  )
  const clockGap = scale(0.04)

  const titleLineMaximum = !hasArtist && !hasAlbum ? 4 : 3
  const fittedTitle = fitWrappedText({
    baseFontSize: scaleType(0.115),
    minimumFontSize: readableFloor,
    availableWidth: contentWidth,
    text: title,
    maximumLineCount: titleLineMaximum,
  })
  // The title is the anchor: when a long title shrinks, the artist and album
  // shrink with it so the hierarchy never inverts.
  const fittedArtist = fitWrappedText({
    baseFontSize: Math.max(
      readableFloor,
      Math.min(
        scale(0.068),
        Math.round(fittedTitle.fontSize * 0.7),
      ),
    ),
    minimumFontSize: readableFloor,
    availableWidth: contentWidth,
    text: visibleArtist,
    maximumLineCount: 2,
  })
  const fittedAlbum = fitWrappedText({
    baseFontSize: Math.max(
      readableFloor,
      Math.min(
        scale(0.054),
        Math.round(fittedTitle.fontSize * 0.55),
      ),
    ),
    minimumFontSize: readableFloor,
    availableWidth: contentWidth,
    text: album,
    maximumLineCount: 2,
  })
  const artistGap = scale(0.022)
  const albumRuleGap = scale(0.036)
  const albumRuleThickness = Math.max(2, scale(0.007))
  const albumGap = scale(0.024)
  const reservedTrackHeight =
    paddingVertical * 2 +
    Math.ceil(
      fittedTitle.fontSize *
        TITLE_LINE_HEIGHT *
        fittedTitle.lineCount,
    ) +
    (hasArtist
      ? artistGap +
        Math.ceil(
          fittedArtist.fontSize *
            ARTIST_LINE_HEIGHT *
            fittedArtist.lineCount,
        )
      : 0) +
    (hasAlbum
      ? albumRuleGap +
        albumRuleThickness +
        albumGap +
        Math.ceil(
          fittedAlbum.fontSize *
            ALBUM_LINE_HEIGHT *
            fittedAlbum.lineCount,
        )
      : 0)
  const dividerThickness =
    tones.rule === null ? Math.max(2, scale(0.007)) : 0
  const clockBandHeight =
    paddingVertical * 2 + clockLineHeight
  const artworkSide = Math.min(
    contentWidth,
    Math.round(height * 0.41),
    height -
      reservedTrackHeight -
      dividerThickness -
      clockBandHeight -
      clockGap,
  )
  const isArtworkShown = hasArtwork && artworkSide > 0
  const bandHeight =
    clockBandHeight +
    (isArtworkShown ? artworkSide + clockGap : 0)

  const titleStyle: CSSProperties = {
    ...buildWrappingLineStyle({
      fontSize: fittedTitle.fontSize,
      letterSpacing: 0,
      lineHeight: TITLE_LINE_HEIGHT,
      lineCount: fittedTitle.lineCount,
    }),
    color: tones.ink,
  }

  return (
    <div
      style={{
        ...buildPanelRootStyle({
          width,
          height,
          colorMode,
        }),
        backgroundColor: tones.paper,
        color: tones.ink,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          width,
          height: bandHeight,
          flexShrink: 0,
          boxSizing: "border-box",
          paddingTop: paddingVertical,
          paddingBottom: paddingVertical,
          paddingLeft: paddingHorizontal,
          paddingRight: paddingHorizontal,
          backgroundColor: tones.rule ?? tones.paper,
        }}
      >
        {isArtworkShown ? (
          <div
            style={{
              display: "flex",
              width: artworkSide,
              height: artworkSide,
              flexShrink: 0,
              marginBottom: clockGap,
            }}
          >
            <img
              alt=""
              src={artworkDataUri}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
              }}
            />
          </div>
        ) : null}
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            width: contentWidth,
            height: clockLineHeight,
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
            }}
          >
            {weekdayPill === "" ? null : (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  paddingLeft: Math.round(
                    pillFontSize * 0.6,
                  ),
                  paddingRight: Math.round(
                    pillFontSize * 0.6,
                  ),
                  paddingTop: pillPaddingVertical,
                  paddingBottom: pillPaddingVertical,
                  borderRadius: Math.round(
                    pillFontSize * 0.45,
                  ),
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
                color: tones.ink,
                marginLeft: dateGap,
              }}
            >
              {dateLabel}
            </div>
          </div>
        </div>
      </div>

      {dividerThickness > 0 ? (
        <div
          style={{
            display: "flex",
            width: contentWidth,
            height: dividerThickness,
            flexShrink: 0,
            marginLeft: paddingHorizontal,
            backgroundColor: tones.ink,
          }}
        />
      ) : null}

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          flexGrow: 1,
          minHeight: 0,
          boxSizing: "border-box",
          paddingLeft: paddingHorizontal,
          paddingRight: paddingHorizontal,
        }}
      >
        <div style={titleStyle}>{title}</div>
        {hasArtist ? (
          <div
            style={{
              ...buildWrappingLineStyle({
                fontSize: fittedArtist.fontSize,
                letterSpacing: 0,
                lineHeight: ARTIST_LINE_HEIGHT,
                lineCount: fittedArtist.lineCount,
              }),
              color: tones.secondaryText,
              marginTop: artistGap,
            }}
          >
            {visibleArtist}
          </div>
        ) : null}
        {hasAlbum ? (
          <div
            style={{
              display: "flex",
              width: Math.round(width * 0.14),
              height: albumRuleThickness,
              flexShrink: 0,
              backgroundColor: tones.rule ?? tones.ink,
              marginTop: albumRuleGap,
            }}
          />
        ) : null}
        {hasAlbum ? (
          <div
            style={{
              ...buildWrappingLineStyle({
                fontSize: fittedAlbum.fontSize,
                letterSpacing: 0,
                lineHeight: ALBUM_LINE_HEIGHT,
                lineCount: fittedAlbum.lineCount,
              }),
              fontWeight: 400,
              color: tones.ink,
              marginTop: albumGap,
            }}
          >
            {album}
          </div>
        ) : null}
      </div>
    </div>
  )
}
