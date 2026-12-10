# Camera alert overlays take priority above announcements and music

- **Status:** Accepted
- **Date:** 2026-12-10
- **Type:** Product and behavior
- **Supersedes:** None; extends [announcements take fullscreen focus instead of song metadata](2026-12-10-announcements-take-fullscreen-focus-instead-of-song-metadata.md) and [the camera alert streams directly and lasts while a person is detected](2026-10-26-the-camera-alert-streams-directly-and-lasts-while-a-person-is-detected.md)
- **Superseded by:** None

## Decision

The `camera-alert` panel spec accepts an optional `alert` input bound to a
`camera-alert.v1` trigger channel (`isActive`, optional `id`, `label`, `reason`,
`atMs`, `durationSeconds` capped at `300`, and `expiresAtMs`). When bound on a
multi-panel or active-only browser view, the panel renders as a fullscreen
priority overlay (`CameraAlertOverlay`) only while the alert trigger is active,
without claiming a layout cell, shifting overview cards, or fetching camera
streams/snapshots while idle.

Overlay priority is strictly ordered:

1. **Camera alert overlay** (`z-index: 6`) — highest priority. Opening a camera
   alert immediately clears any active announcement overlay, suppresses incoming
   announcements and music track spotlights while active, and stays mounted
   without reconnecting live video when an automation extends the alert's hold
   duration.
2. **Announcement spotlight** (`z-index: 5`) — takes precedence over music track
   focus when no camera alert is active.
3. **New-track spotlight** (`z-index: 4`) — takes temporary focus when neither a
   camera alert nor an announcement is active.

Clicking the header Dismiss button or pressing `Escape` closes the camera alert
overlay early without preventing a later alert with a new ID from appearing, and
an explicit `isActive: false` clears the overlay immediately. Slow and
super-slow displays remain excluded from camera alert overlays.

## Context

Named browser screens do not register as per-device MQTT override targets, so a
priority camera alert that temporarily took over physical wall displays did not
appear on desktop browser overview screens. When a visitor arrives at the door,
the camera feed is more urgent than spoken announcement text or song metadata.

## Why

Reusing `camera-alert` with an optional `camera-alert.v1` trigger binding lets
existing single-panel camera alert views stay unchanged while enabling
zero-idle-cost fullscreen priority overlays on multi-panel browser overviews.
The installation automation continues to own detection timing, extension, and
clearing, while CastKit enforces display capability limits, hard expiry, local
dismissal, and overlay priority.

## Evidence

Owner request, 2026-12-10:

> For the front door camera that shows on other devices, is that something we can also overlay on this view? when it occurs as priority? Higher priority than announcement text.

Unit and four-window browser tests in
`packages/server/src/platform/sources/mqtt.test.ts`,
`packages/server/src/platform/viewActivity.test.ts`,
`packages/slatecast/src/views/cameraAlertOverlay.test.ts`, and
`packages/slatecast/src/platform/CameraAlertOverlay.test.tsx` verify
normalization, idle zero-fetch mounting, camera-over-announcement and
camera-over-music priority, duration extension, dismissal, clearing, and slow
display exclusion.
