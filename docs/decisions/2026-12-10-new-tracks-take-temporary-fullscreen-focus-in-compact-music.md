# New tracks take temporary fullscreen focus in compact music

- **Status:** Accepted
- **Date:** 2026-12-10
- **Type:** Display presentation and motion
- **Supersedes:** None
- **Superseded by:** None

## Decision

When a compact Music Player card starts playing a new track on an `instant`
display, it takes brief fullscreen focus over the composition, showing large
album artwork, the track title, the artist, and the album. After a short hold
(`trackFocusSeconds`, default `4`, configurable in CastKit management from `0`
to `30`, where `0` disables it), the spotlight zooms smoothly back into the
compact music card's exact partitioned spot while the artwork lands directly
onto the card's artwork slot.

The spotlight triggers only after an initial ready baseline is established, so
loading or switching to a view with a song already playing does not interrupt
the screen. Pausing and resuming the same track does not re-trigger it;
stopping playback clears the baseline so the next song that starts playing gets
focus, including when an active-only view mounts the music card for the first
time. Tapping the spotlight or pressing Escape dismisses it early. Open detail
views (such as a child's tasks or the expanded full Music Player) suppress
temporary focus. Non-`instant` displays never show the temporary spotlight, and
`prefers-reduced-motion: reduce` removes the zoom motion while preserving clean
entry and dismissal.

## Context

In partitioned adaptive views, the compact Music Player card sits at the bottom
alongside higher-priority panels, keeping the overview readable while making
track changes easy to miss from across a desk or room.

## Why

A brief fullscreen spotlight gives each new song clear legibility for artwork,
title, artist, and album without permanently displacing the overview. Zooming
the frame and square artwork back into the partitioned card's exact measured
spot connects the temporary focus to the permanent layout, matching the
composition's existing priority-reflow motion while keeping non-`instant`
displays and reduced-motion preferences calm.

## Evidence

Owner request, 2026-12-10:

> When a new song starts playing, I think it should animate like how we animate points. It should focus and show the album + artist and title + image fullscreen, then zoom it out back into the spot it will be when partitioned. But that way, it brings itself super temporary focus.

Unit and four-window browser tests in
`packages/slatecast/src/views/trackSpotlight.test.ts` and
`packages/slatecast/src/platform/TrackSpotlight.test.tsx` verify baseline
suppression, track-change focus and zoom-out geometry, idle-to-playing entry in
active-only compositions, pause/resume immunity, early dismissal, detail-focus
suppression, non-`instant` opt-out, and reduced-motion behavior.
