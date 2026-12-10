# Announcements take fullscreen focus instead of song metadata

- **Status:** Accepted
- **Date:** 2026-12-10
- **Type:** Product and behavior
- **Supersedes:** None; extends [new tracks take temporary fullscreen focus in compact music](2026-12-10-new-tracks-take-temporary-fullscreen-focus-in-compact-music.md)
- **Superseded by:** None

## Decision

When a spoken or visual announcement arrives on an `instant` display configured
with an `announcements` overlay panel (`announcements.v1`), CastKit brings the
announcement text into temporary fullscreen focus over the composition instead
of surfacing music album, artist, or title metadata.

The Music Assistant source marks players whose own `current_media`, active
group, synced parent, or group member is playing an announcement
(`player.isAnnouncing: true`), avoids reporting an idle or paused music queue as
`playing` during an announcement, and prefers a music-playing player over an
announcing player during automatic selection. Compact music panels suppress and
dismiss track spotlights whenever either `player.isAnnouncing` or a composition
announcement overlay is active, and preserve the last played track baseline
across Music Assistant's brief stop-and-resume cycle so resuming the interrupted
song does not re-trigger track focus.

The `announcements` panel renders as a non-layout fullscreen overlay whenever
paired with other panels or used in an active-only view, so overview panels do
not shift when an announcement opens or closes. Its hold duration is
configurable in CastKit management (`focusSeconds`, default `8`, range `0–30`,
where `0` disables it) alongside an optional comma-separated `targets` filter.
Clicking the overlay or pressing `Escape` dismisses it immediately, stale
announcements are ignored on load, and non-`instant` displays skip the overlay.

## Context

Music Assistant plays TTS announcements over the same speaker groups that play
music. Without announcement awareness, an announcement on an idle or paused
speaker made the player report `playback_state: "playing"` while the queue still
held the previous song, falsely popping up the fullscreen track spotlight with
unrelated album, artist, and title metadata. Similarly, an announcement that
interrupted active music stopped and resumed the queue, causing the resumed song
to re-trigger track focus.

## Why

During a house announcement, the person looking at the screen wants to read the
announcement message itself rather than seeing album art for an interrupted or
previously queued song. Separating `announcements.v1` as a generic contract also
lets announcements appear on views even when no music is playing, while Music
Assistant's `isAnnouncing` flag guards track focus even on views without an
announcement channel.

## Evidence

Owner request, 2026-12-10:

> We focus on the currently-playing song, but when an announcement shows up, it should show the announcement text rather than the new song album, artist, title, etc

Unit and four-window browser tests in
`packages/server/src/platform/sources/musicAssistant.test.ts`,
`packages/server/src/platform/sources/mqtt.test.ts`,
`packages/server/src/platform/viewActivity.test.ts`,
`packages/slatecast/src/views/announcementSpotlight.test.ts`,
`packages/slatecast/src/views/trackSpotlight.test.ts`, and
`packages/slatecast/src/platform/AnnouncementSpotlight.test.tsx` verify
announcement detection, MQTT normalization, fullscreen announcement rendering,
track-spotlight suppression, post-announcement resume grace, and dismissal.
