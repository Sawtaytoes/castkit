import type { ContractData } from "@castkit/sdk/contracts"
import { defined } from "@castkit/sdk/defined"
import {
  render,
  screen,
  waitFor,
} from "@testing-library/preact"
import userEvent from "@testing-library/user-event"
import { expect, test } from "vitest"
import { buildMusicPlayer } from "../__fixtures__/buildMusicPlayer.ts"
import { pointsOverviewFixture } from "./__fixtures__/pointsOverview.ts"
import { DisplayComposition } from "./PlatformApp.tsx"
import "../styles.css"
import "./platform.css"

const withAnnouncementsPanel = ({
  announcement,
  focusSeconds = 8,
  targets,
  musicOverride,
  repaint = "instant",
  isMusicActive = true,
}: {
  announcement?: ContractData["announcements.v1"]["current"]
  focusSeconds?: number
  targets?: string
  musicOverride?: Partial<ContractData["music-player.v1"]>
  repaint?: "instant" | "fast" | "slow"
  isMusicActive?: boolean
} = {}) => {
  const base = pointsOverviewFixture({ hasMusic: true })
  const musicChannel = defined(base.channels.music)
  const baseMusic =
    musicChannel.data as ContractData["music-player.v1"]
  const musicData = {
    ...baseMusic,
    ...musicOverride,
  }
  return {
    ...base,
    displayProperties: {
      ...base.displayProperties,
      repaint,
    },
    view: {
      ...base.view,
      panels: [
        ...base.view.panels,
        {
          id: "announcements",
          specId: "announcements",
          bindings: { data: "announcements" },
          settings: {
            focusSeconds,
            ...(targets !== undefined ? { targets } : {}),
          },
        },
      ],
    },
    panelActivity: {
      ...base.panelActivity,
      music: isMusicActive,
      announcements: false,
    },
    channels: {
      ...base.channels,
      music: {
        ...musicChannel,
        data: musicData,
      },
      announcements: {
        id: "announcements",
        type: "announcements.v1" as const,
        status: "ready" as const,
        data: announcement ? { current: announcement } : {},
      },
    },
  }
}

test("an incoming announcement shows announcement text fullscreen instead of track metadata and does not shift overview panels", async () => {
  const initialSnapshot = withAnnouncementsPanel()
  const mounted = render(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={initialSnapshot}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  await document.fonts.ready
  expect(
    mounted.container.querySelector(
      ".announcement-spotlight",
    ),
  ).toBeNull()
  expect(
    mounted.container.querySelectorAll(
      "[data-spec='announcements']",
    ),
  ).toHaveLength(0)

  const musicDuringAnnouncement = buildMusicPlayer({
    nowMs: Date.now(),
    currentIndex: 13,
  })
  const announcingSnapshot = withAnnouncementsPanel({
    announcement: {
      id: "ann-dinner",
      message: "Dinner is ready in the kitchen.",
      target: "All Speakers",
      atMs: Date.now(),
    },
    musicOverride: {
      ...musicDuringAnnouncement,
      player: {
        ...defined(musicDuringAnnouncement.player),
        isAnnouncing: true,
      },
    },
  })
  mounted.rerender(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={announcingSnapshot}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  await waitFor(() =>
    expect(
      screen.getByText("Dinner is ready in the kitchen."),
    ).toBeVisible(),
  )
  expect(screen.getByText("All Speakers")).toBeVisible()
  expect(
    mounted.container.querySelector(
      ".music-track-spotlight",
    ),
  ).toBeNull()

  await userEvent.click(
    screen.getByRole("button", {
      name: "Dismiss announcement",
    }),
  )
  await waitFor(() =>
    expect(
      mounted.container.querySelector(
        ".announcement-spotlight",
      ),
    ).toBeNull(),
  )
})

test("an announcement replaces an active song spotlight and keeps resuming the interrupted track from re-triggering track focus", async () => {
  const initial = withAnnouncementsPanel()
  const mounted = render(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={initial}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  await document.fonts.ready

  const songTwo = buildMusicPlayer({
    nowMs: Date.now(),
    currentIndex: 13,
  })
  mounted.rerender(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={withAnnouncementsPanel({
          musicOverride: songTwo,
        })}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  await waitFor(() =>
    expect(
      mounted.container.querySelector(
        ".music-track-spotlight",
      ),
    ).not.toBeNull(),
  )

  mounted.rerender(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={withAnnouncementsPanel({
          musicOverride: {
            ...songTwo,
            player: {
              ...defined(songTwo.player),
              state: "idle",
              isAnnouncing: true,
            },
          },
          announcement: {
            id: "ann-print",
            message: "The 3D print is finished.",
            target: "Workshop Speakers",
            atMs: Date.now(),
          },
        })}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  await waitFor(() => {
    expect(
      screen.getByText("The 3D print is finished."),
    ).toBeVisible()
    expect(
      mounted.container.querySelector(
        ".music-track-spotlight",
      ),
    ).toBeNull()
  })

  await userEvent.keyboard("{Escape}")
  await waitFor(() =>
    expect(
      mounted.container.querySelector(
        ".announcement-spotlight",
      ),
    ).toBeNull(),
  )

  // Resuming the same track after the announcement ends must not re-open track spotlight.
  mounted.rerender(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={withAnnouncementsPanel({
          musicOverride: songTwo,
        })}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  await new Promise<void>((resolve) =>
    window.setTimeout(resolve, 120),
  )
  expect(
    mounted.container.querySelector(
      ".music-track-spotlight",
    ),
  ).toBeNull()
})

test("stale announcements, disabled focusSeconds, target mismatches, and slow displays do not show the overlay", async () => {
  const stale = withAnnouncementsPanel({
    announcement: {
      id: "ann-stale",
      message: "Old announcement",
      atMs: Date.now() - 60_000,
    },
  })
  const mounted = render(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={stale}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  await document.fonts.ready
  expect(
    mounted.container.querySelector(
      ".announcement-spotlight",
    ),
  ).toBeNull()

  mounted.rerender(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={withAnnouncementsPanel({
          focusSeconds: 0,
          announcement: {
            id: "ann-disabled",
            message: "Disabled announcement",
            atMs: Date.now(),
          },
        })}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  expect(
    mounted.container.querySelector(
      ".announcement-spotlight",
    ),
  ).toBeNull()

  mounted.rerender(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={withAnnouncementsPanel({
          targets: "Workshop Speakers",
          announcement: {
            id: "ann-other-room",
            message: "Upstairs only",
            target: "Upstairs Speakers",
            atMs: Date.now(),
          },
        })}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  expect(
    mounted.container.querySelector(
      ".announcement-spotlight",
    ),
  ).toBeNull()

  mounted.rerender(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={withAnnouncementsPanel({
          repaint: "slow",
          announcement: {
            id: "ann-slow",
            message: "Skipped on e-ink",
            atMs: Date.now(),
          },
        })}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  expect(
    mounted.container.querySelector(
      ".announcement-spotlight",
    ),
  ).toBeNull()
})
