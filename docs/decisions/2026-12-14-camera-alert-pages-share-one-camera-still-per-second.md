# Camera alert pages share one camera still per second

- **Status:** Accepted
- **Date:** 2026-12-14
- **Type:** Performance
- **Supersedes:** None; builds on [the camera alert streams directly and lasts while a person is detected](2026-10-26-the-camera-alert-streams-directly-and-lasts-while-a-person-is-detected.md)
- **Superseded by:** None

## Decision

The alert page keeps asking for a camera still about once a second, but the server
answers every page that shows the same camera from one source request. A still
request (`kind=camera`) that arrives while another for the same channel and asset
is in flight, or within 900 ms of when that request started, receives the same
picture. The query is not part of the key: no source reads it for a still, and a
page's cache-busting `frame` parameter must not split it. At most 64 cameras are
shared at once; past that, a request is answered without being kept. Home Assistant therefore serves about one still per camera per second,
however many browser kiosks and image-stream worker pages show the alert.

A failed request is shared only with the pages already waiting for it, and the
route still answers it with 502. For `kind=camera`, the route now accepts only the
still picture types (JPEG, PNG, WebP, GIF, AVIF, and SVG): an MJPEG stream or a video
under `kind=camera`, which it used to pass through, is refused with 415 and never
read or kept. No source serves either under that kind; streams use `kind=stream`
and `kind=hls`. A still larger than 16 MiB is refused as soon as reading passes that size. A page that leaves stops waiting
without cancelling the shared request. The response to each page is still
`private, no-store`.

A page that is hidden stops asking after its current request and asks again as soon
as it is shown.

The page does not read the server's decoded frame feed (`?kind=frames`).

## Context

After [#307](https://github.com/Sawtaytoes/castkit/pull/307), image-stream panels
take camera frames from the server's single decoder. The alert page itself still
fetched one still per second in every browser kiosk and in every image-stream
worker's page, which stays loaded for touch and the stale-feed fallback. The
server forwarded each request to Home Assistant's `camera_proxy`, so five workers
and two browsers meant seven snapshots each second for one camera.

## Why

- **The frame feed is the wrong shape for a page.** It is a panel-sized RGB565 patch,
  at most 480 px, made for one board profile. A browser would need a new JPEG
  encoding of it and would show a large kiosk a 480 px picture instead of the
  camera's full-resolution still.
- **The frame feed starts a decoder.** Reading it opens Home Assistant's HLS stream
  and runs ffmpeg for 15 s after the last read. One kiosk alone would cost more than
  the still it replaces.
- **Sharing the still keeps the page unchanged.** Touch targets, swipes, dismissal,
  the live/snapshot label, and the fallback capture work as before; only the number of
  source requests changes.
- **A 900 ms window, not a full second.** One page polling every second always gets a
  new picture, while pages that poll at different moments share one.

## Evidence

- The maintainer's task tracker, 2026-12-14: the alert page still fetched a still every second in every browser.
- Tests: `packages/server/src/camera/sharedCameraStills.test.ts` (in-flight sharing,
  window reuse and expiry, separate cameras, failures, streams, size limit, a leaving
  page), `packages/server/src/platform/platform.test.ts` (three display requests make
  one source request), and `packages/slatecast/src/platform/CameraSnapshot.test.tsx`
  (a hidden page stops asking and asks again when shown), in all four windows.
