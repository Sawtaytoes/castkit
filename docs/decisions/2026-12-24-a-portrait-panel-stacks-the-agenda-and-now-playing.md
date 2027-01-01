# A portrait panel stacks Clock (Agenda) and Now Playing

- **Status:** Accepted
- **Date:** 2026-12-24
- **Type:** Product behavior / View layout
- **Supersedes:** For portrait panels only, the "every other panel" layout in [Now Playing on a landscape gray panel uses a gray art column](2026-12-22-now-playing-on-a-landscape-gray-panel-uses-a-gray-art-column.md), and the 640x400 forecast minimum in [The forecast names what falls and calls out high wind](2026-12-22-the-forecast-names-what-falls-and-calls-out-high-wind.md)
- **Superseded by:** [A temperature label never covers the line of its graph](2027-01-01-a-temperature-label-never-covers-the-line-of-its-graph.md), for the label that covers the line only

## Decision

A panel is **portrait** when it is at least 400 px wide and at least 1.25 times
as tall as it is wide (`getIsPortraitPanel`). A nearly square panel keeps the
side-by-side layouts, because it has no spare height. On a portrait panel, two
views stack their parts at full width.

- **Clock (Agenda):** the time, the date, the weather now with the day's range,
  the hazard lines, the hourly graph, and the agenda.
  - The events choose their rows first, down to a smallest graph height, and the
    graph takes what is left. A free day gets a tall graph.
  - A summary too long for one line wraps to a second. Only rows that finish on
    the panel are drawn, and a two-line row counts as its real height.
  - Both hazard lines fit beside a full agenda. Wind still leads if only one fits.
  - The graph keeps enough height for its curve to stay clear of its labels. A panel
    too short for the precipitation bars as well, such as 400x500 in Spectra 6,
    leaves them out. The precipitation hazard line then leads, so the chance is still
    shown.
  - On a steep curve, a temperature label slides to the side where the curve falls
    away. It stops at the graph's edge and before the next label, and only a label
    that cannot slide clear covers the line behind it. The curve does not swing past a
    sharp turn. Landscape graphs do not need this and are unchanged.
- **Now Playing (Dashboard):** a band across the top holds the album art over one
  line with the time, the weekday pill, and the date. The title, artist, and album
  take the paper below.
  - The band is the `rule` gray. A panel with no gray for it keeps paper and draws
    a line under the band.
  - The title takes up to three lines, or four when it is the only text, and
    shrinks until it fits, before it breaks a word in two. The art gives up height
    to a long track.

Both views count wrapped lines from the bold font's real glyph widths
(`estimateBoldTextWidthEm`), because one average width cut off names in capitals.

The landscape and portrait layouts share one graph, range bar, and hazard line
(`ForecastChart`, `ForecastRangeBar`, and `ForecastCalloutLine`).

A portrait display is registered with its portrait size and rotation 0, for
example 480x800, and its firmware turns the picture
([rule](2026-09-11-a-panels-registry-size-is-its-layout-box-and-rotation-never-re-lays-out.md)).

## Context

Every forecast and Now Playing layout assumed a landscape panel. At 480x800,
Clock (Agenda) dropped the forecast graph and cut off the temperature and the
condition. Now Playing drew the art past the right edge and left no room for the
title at all.

## Why

The owner is turning an 800x480 four-gray desk panel on its end, because the
space for it became narrower. The graph is the reason that panel shows
Clock (Agenda), so portrait must keep it.

The parts keep the look the owner already chose for landscape: the weekday pill,
the gray punctuation in the time, the gray behind the art, and the short rule over
the album.

## Evidence

- Owner, chat, 2026-12-24: "I'm wondering if a vertical orientation would work
  better", then, after seeing the broken portrait renders and the plan for both
  views: "Yes, I can see it all, start on the layouts".
- Before and after at 480x800 in four grays:
  [before](../images/2026-12-24-portrait-views-before.png),
  [after](../images/2026-12-24-portrait-views-after.png).
- 120 landscape frames (six sizes, four color modes, Satori) were byte-identical
  before and after the shared parts moved into their own components.
- The line count was never lower than Satori's own in 3,000 random strings of
  English and Japanese words.
- Tests: `ClockAgendaPortrait.test.ts`, `ForecastChart.test.ts`,
  `NowPlayingPortrait.test.ts`, and `viewStyles.test.ts` in `packages/views/src`.
