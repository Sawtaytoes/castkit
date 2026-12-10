import { defined } from "@castkit/sdk/defined"
import { expect, test } from "vitest"
import { buildMusicPlayer } from "../__fixtures__/buildMusicPlayer.ts"
import {
  computeArtworkFlipTransform,
  computeSpotlightClipInset,
  DEFAULT_TRACK_FOCUS_SECONDS,
  getTrackSpotlightKey,
  MAX_TRACK_FOCUS_SECONDS,
  observeTrackPlayback,
  readTrackFocusSeconds,
} from "./trackSpotlight.ts"

const playingTrack = (
  currentIndex: number,
  state:
    | "playing"
    | "paused"
    | "idle"
    | "unavailable" = "playing",
) =>
  buildMusicPlayer({
    nowMs: 1_700_000_000_000,
    currentIndex,
    state,
  })

test("readTrackFocusSeconds defaults and clamps numeric settings", () => {
  expect(readTrackFocusSeconds(undefined)).toBe(
    DEFAULT_TRACK_FOCUS_SECONDS,
  )
  expect(readTrackFocusSeconds("4")).toBe(
    DEFAULT_TRACK_FOCUS_SECONDS,
  )
  expect(readTrackFocusSeconds(Number.NaN)).toBe(
    DEFAULT_TRACK_FOCUS_SECONDS,
  )
  expect(readTrackFocusSeconds(0)).toBe(0)
  expect(readTrackFocusSeconds(-5)).toBe(0)
  expect(readTrackFocusSeconds(6)).toBe(6)
  expect(readTrackFocusSeconds(120)).toBe(
    MAX_TRACK_FOCUS_SECONDS,
  )
})

test("getTrackSpotlightKey returns player and item identity or undefined without a track", () => {
  const data = playingTrack(12)
  expect(getTrackSpotlightKey(data)).toBe(
    "desk-group:row-12",
  )
  expect(
    getTrackSpotlightKey({ ...data, current: undefined }),
  ).toBeUndefined()
  expect(getTrackSpotlightKey(null)).toBeUndefined()
})

test("observeTrackPlayback sets a baseline on first ready snapshot and triggers on new playing tracks", () => {
  const waiting = observeTrackPlayback({
    previous: { hasInitialized: false },
    data: playingTrack(12),
    isChannelReady: false,
  })
  expect(waiting.isNewPlayingTrack).toBe(false)
  expect(waiting.next.hasInitialized).toBe(false)

  const initial = observeTrackPlayback({
    previous: waiting.next,
    data: playingTrack(12),
    isChannelReady: true,
  })
  expect(initial.isNewPlayingTrack).toBe(false)
  expect(initial.next).toEqual({
    hasInitialized: true,
    lastPlayedTrackKey: "desk-group:row-12",
  })

  const repeated = observeTrackPlayback({
    previous: initial.next,
    data: playingTrack(12),
    isChannelReady: true,
  })
  expect(repeated.isNewPlayingTrack).toBe(false)

  const nextSong = observeTrackPlayback({
    previous: repeated.next,
    data: playingTrack(13),
    isChannelReady: true,
  })
  expect(nextSong.isNewPlayingTrack).toBe(true)
  expect(nextSong.next.lastPlayedTrackKey).toBe(
    "desk-group:row-13",
  )
})

test("observeTrackPlayback ignores pause/resume of the same track, triggers after idle or paused skip", () => {
  const initial = observeTrackPlayback({
    previous: { hasInitialized: false },
    data: playingTrack(12),
    isChannelReady: true,
  })
  const paused = observeTrackPlayback({
    previous: initial.next,
    data: playingTrack(12, "paused"),
    isChannelReady: true,
  })
  expect(paused.isNewPlayingTrack).toBe(false)

  const resumed = observeTrackPlayback({
    previous: paused.next,
    data: playingTrack(12, "playing"),
    isChannelReady: true,
  })
  expect(resumed.isNewPlayingTrack).toBe(false)

  const pausedNext = observeTrackPlayback({
    previous: resumed.next,
    data: playingTrack(14, "paused"),
    isChannelReady: true,
  })
  expect(pausedNext.isNewPlayingTrack).toBe(false)

  const playedNext = observeTrackPlayback({
    previous: pausedNext.next,
    data: playingTrack(14, "playing"),
    isChannelReady: true,
  })
  expect(playedNext.isNewPlayingTrack).toBe(true)

  const stopped = observeTrackPlayback({
    previous: playedNext.next,
    data: {
      ...playingTrack(14, "idle"),
      current: undefined,
    },
    isChannelReady: true,
  })
  expect(stopped.isNewPlayingTrack).toBe(false)
  expect(stopped.next.lastPlayedTrackKey).toBeUndefined()

  const restarted = observeTrackPlayback({
    previous: stopped.next,
    data: playingTrack(14, "playing"),
    isChannelReady: true,
  })
  expect(restarted.isNewPlayingTrack).toBe(true)
})

test("observeTrackPlayback suppresses track spotlight during announcements and post-announcement resume of the same track", () => {
  const baseTime = 1_700_000_000_000
  const initial = observeTrackPlayback({
    previous: { hasInitialized: false },
    data: playingTrack(12),
    isChannelReady: true,
    nowMs: baseTime,
  })

  // Announcement starts while track 12 was playing.
  const baseTrack = playingTrack(12, "playing")
  const announcing = observeTrackPlayback({
    previous: initial.next,
    data: {
      ...baseTrack,
      player: {
        ...defined(baseTrack.player),
        isAnnouncing: true,
      },
    },
    isChannelReady: true,
    isAnnouncementActive: true,
    nowMs: baseTime + 1_000,
  })
  expect(announcing.isNewPlayingTrack).toBe(false)
  expect(announcing.next.lastPlayedTrackKey).toBe(
    "desk-group:row-12",
  )

  // Music Assistant briefly goes idle right after the announcement ends.
  const briefIdle = observeTrackPlayback({
    previous: announcing.next,
    data: {
      ...playingTrack(12, "idle"),
      current: undefined,
    },
    isChannelReady: true,
    isAnnouncementActive: false,
    lastAnnouncementAtMs: baseTime + 5_000,
    nowMs: baseTime + 6_000,
  })
  expect(briefIdle.isNewPlayingTrack).toBe(false)
  expect(briefIdle.next.lastPlayedTrackKey).toBe(
    "desk-group:row-12",
  )

  // Resuming the same song inside the grace window does not re-trigger track spotlight.
  const resumedSame = observeTrackPlayback({
    previous: briefIdle.next,
    data: playingTrack(12, "playing"),
    isChannelReady: true,
    isAnnouncementActive: false,
    lastAnnouncementAtMs: baseTime + 5_000,
    nowMs: baseTime + 7_000,
  })
  expect(resumedSame.isNewPlayingTrack).toBe(false)

  // Switching to a genuinely new song after the announcement still triggers spotlight.
  const nextSong = observeTrackPlayback({
    previous: resumedSame.next,
    data: playingTrack(13, "playing"),
    isChannelReady: true,
    isAnnouncementActive: false,
    lastAnnouncementAtMs: baseTime + 5_000,
    nowMs: baseTime + 8_000,
  })
  expect(nextSong.isNewPlayingTrack).toBe(true)

  // Idle after the grace window clears the baseline normally.
  const laterIdle = observeTrackPlayback({
    previous: nextSong.next,
    data: {
      ...playingTrack(13, "idle"),
      current: undefined,
    },
    isChannelReady: true,
    isAnnouncementActive: false,
    lastAnnouncementAtMs: baseTime + 5_000,
    nowMs: baseTime + 30_000,
  })
  expect(laterIdle.next.lastPlayedTrackKey).toBeUndefined()
})

test("computeSpotlightClipInset and computeArtworkFlipTransform calculate exact landing geometry", () => {
  expect(
    computeSpotlightClipInset({
      hostBounds: {
        left: 16,
        top: 16,
        right: 1008,
        bottom: 584,
        width: 992,
        height: 568,
      },
      targetBounds: {
        left: 16,
        top: 434,
        right: 1008,
        bottom: 584,
        width: 992,
        height: 150,
      },
    }),
  ).toBe("inset(418px 0px 0px 0px round 16px)")

  expect(
    computeSpotlightClipInset({
      hostBounds: {
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        width: 0,
        height: 0,
      },
      targetBounds: {
        left: 0,
        top: 0,
        right: 100,
        bottom: 100,
        width: 100,
        height: 100,
      },
    }),
  ).toBeUndefined()

  expect(
    computeArtworkFlipTransform({
      sourceBounds: {
        left: 100,
        top: 120,
        right: 400,
        bottom: 420,
        width: 300,
        height: 300,
      },
      targetBounds: {
        left: 40,
        top: 450,
        right: 115,
        bottom: 525,
        width: 75,
        height: 75,
      },
    }),
  ).toBe("translate(-60px, 330px) scale(0.25, 0.25)")

  expect(
    computeArtworkFlipTransform({
      sourceBounds: {
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        width: 0,
        height: 0,
      },
      targetBounds: {
        left: 10,
        top: 10,
        right: 74,
        bottom: 74,
        width: 64,
        height: 64,
      },
    }),
  ).toBeUndefined()
})
