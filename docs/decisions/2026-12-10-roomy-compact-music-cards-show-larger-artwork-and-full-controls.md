# Roomy compact music cards show larger artwork and full controls

- **Status:** Accepted
- **Date:** 2026-12-10
- **Type:** Product and layout
- **Supersedes:** None; extends [compact music uses wide space and yields to work](2026-10-28-compact-music-uses-wide-space-and-yields-to-work.md) for tall wide allocations
- **Superseded by:** None

## Decision

When a wide compact Music Player card receives generous height (`260 px` and
above), it promotes a full-height square album cover (scaling up to `340 px`,
bounded by card height and player-column width) alongside single-line
ellipsized track metadata, a live waveform seek bar, and full
Favorite/Previous/Play-Pause/Next transport from the full Music Player. At
`320 px` and above, it also adds the Volume slider and player/speaker-group
picker chip.

In rich mode, the primary player column uses `40%` of the card width clamped to
`480–760 px` (previously capped at `480 px`), and higher-priority panels (AI
Usage, 3D Printers, Rip Deck, and Points) keep their composition space while the
music queue adapts to the remaining card width. In the upcoming queue grid,
column count is bounded by the columns the visible upcoming items actually fill,
preventing empty trailing columns from truncating track titles when the queue
is shorter than the maximum grid capacity. Selecting either the artwork or the
track details still opens the full Music Player with played history, lyrics,
and the complete queue.

## Context

In tall desktop browser windows, the adaptive overview can give the compact
Music Player `320–450 px` of vertical height and `1400–1900 px` of width. The
previous compact layout capped album artwork at `144 px`, capped the player
column at `480 px`, omitted seek/volume/speaker controls, and laid out empty
trailing queue columns when fewer upcoming tracks existed than columns fit.

## Why

Allocated space should improve displayed information and direct usability
rather than sitting empty. Reusing the full player's `SeekBar`, `Transport`,
`Volume`, and `PlayerChip` components gives tall desktop views direct playback,
scrubbing, volume, and speaker-group control without extra clicks, while short
and narrow allocations retain the existing compact chrome and priority rules.

## Evidence

Owner feedback, 2026-12-10:

> Look at all the space not used in this music player view. The thumbnail could be way larger here! We have enough space to even show most of this view.

Unit and four-window browser tests in
`packages/slatecast/src/views/compactMusicLayout.test.ts` and
`packages/slatecast/src/platform/CompactMusic.test.tsx` verify artwork scaling,
waveform/transport/volume/speaker rendering and action routing, non-clipping
bounds, filled-column queue sizing, and return to compact chrome at smaller
sizes.
