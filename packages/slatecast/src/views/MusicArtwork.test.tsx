import {
  render,
  screen,
  waitFor,
} from "@testing-library/preact"
import userEvent from "@testing-library/user-event"
import { HttpResponse, http } from "msw"
import { setupWorker } from "msw/browser"
import { afterAll, beforeAll, expect, test } from "vitest"
import { buildMusicPlayer } from "../__fixtures__/buildMusicPlayer.ts"
import { pointsOverviewFixture } from "../platform/__fixtures__/pointsOverview.ts"
import { IdleDashboard } from "../platform/IdleDashboard.tsx"
import { DisplayComposition } from "../platform/PlatformApp.tsx"
import { CompactMusicPlayer } from "./CompactMusicPlayer.tsx"
import { MusicPlayer } from "./MusicPlayer.tsx"
import "../styles.css"
import "../platform/platform.css"
import "../platform/idleDashboard.css"
import { defined } from "@castkit/sdk/defined"

const worker = setupWorker(
  http.get(
    "*/music-artwork-:color.svg",
    ({ params }) =>
      new HttpResponse(
        `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="${params.color === "red" ? "#ef4848" : "#4868ef"}"/></svg>`,
        { headers: { "Content-Type": "image/svg+xml" } },
      ),
  ),
)
beforeAll(() =>
  worker.start({
    quiet: true,
    onUnhandledRequest: "bypass",
  }),
)
afterAll(() => worker.stop())

test.each([
  "compact",
  "full",
])("%s background follows each current track's artwork", async (presentation) => {
  document.documentElement.dataset.scheme = "dark"
  const data = buildMusicPlayer({ nowMs: Date.now() })
  const View =
    presentation === "compact"
      ? CompactMusicPlayer
      : MusicPlayer
  const content = (color: string) => (
    <main
      class="platform"
      style={{
        position: "relative",
        width: 969,
        height: 300,
        padding: 0,
      }}
    >
      <View
        data={{
          ...data,
          current: {
            ...defined(data.current),
            queueItemId: `artwork-${color}`,
            artworkPath: `/music-artwork-${color}.svg`,
          },
        }}
        layout="side-by-side"
        isLyricsTabVisible
        playedRowCount={2}
        isControlEnabled
        onAction={async () => undefined}
      />
    </main>
  )
  const mounted = render(content("red"))
  const card = defined(
    mounted.container.querySelector(
      presentation === "compact"
        ? ".compact-music"
        : ".music-player",
    ),
  )
  await waitFor(() =>
    expect(
      getComputedStyle(card).getPropertyValue(
        "--music-accent",
      ),
    ).toMatch(/rgb\(/),
  )
  const firstAccent = getComputedStyle(
    card,
  ).getPropertyValue("--music-accent")
  const first = getComputedStyle(card).backgroundImage
  expect(first).toContain("gradient")
  mounted.rerender(content("blue"))
  await waitFor(() => {
    expect(
      getComputedStyle(card).getPropertyValue(
        "--music-accent",
      ),
    ).toMatch(/rgb\(/)
    expect(
      getComputedStyle(card).getPropertyValue(
        "--music-accent",
      ),
    ).not.toBe(firstAccent)
    expect(getComputedStyle(card).backgroundImage).not.toBe(
      first,
    )
  })
})

test("hosted compact music expands artwork tint across the outer panel and clears it when expanded", async () => {
  document.documentElement.dataset.scheme = "dark"
  const base = pointsOverviewFixture({
    hasMusic: true,
    isBusy: true,
  })
  const baseMusic = buildMusicPlayer({ nowMs: Date.now() })
  const makeSnapshot = (color: string) => ({
    ...base,
    channels: {
      ...base.channels,
      music: {
        ...defined(base.channels.music),
        data: {
          ...baseMusic,
          current: {
            ...defined(baseMusic.current),
            queueItemId: `panel-artwork-${color}`,
            artworkPath: `/music-artwork-${color}.svg`,
          },
        },
      },
    },
  })
  const mounted = render(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={makeSnapshot("red")}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  const panel = defined(
    mounted.container.querySelector<HTMLElement>(
      '.platform-panel[data-spec="music-player"]',
    ),
  )
  const inner = defined(
    panel.querySelector<HTMLElement>(".compact-music"),
  )
  await waitFor(() =>
    expect(
      getComputedStyle(panel).getPropertyValue(
        "--music-accent",
      ),
    ).toMatch(/rgb\(/),
  )
  const redAccent = getComputedStyle(
    panel,
  ).getPropertyValue("--music-accent")
  const redBackground =
    getComputedStyle(panel).backgroundImage
  expect(redBackground).toContain("gradient")
  expect(getComputedStyle(inner).backgroundImage).toBe(
    "none",
  )

  mounted.rerender(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={makeSnapshot("blue")}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  await waitFor(() => {
    expect(
      getComputedStyle(panel).getPropertyValue(
        "--music-accent",
      ),
    ).not.toBe(redAccent)
    expect(
      getComputedStyle(panel).backgroundImage,
    ).not.toBe(redBackground)
  })

  await userEvent.click(
    screen.getByRole("button", {
      name: "Open full music player and queue",
    }),
  )
  await waitFor(() => {
    expect(getComputedStyle(panel).backgroundImage).toBe(
      "none",
    )
    expect(
      panel.style.getPropertyValue("--music-accent"),
    ).toBe("")
  })

  await userEvent.click(
    screen.getByRole("button", {
      name: "Back to overview",
    }),
  )
  await waitFor(() =>
    expect(
      getComputedStyle(panel).backgroundImage,
    ).toContain("gradient"),
  )
})

test("idle dashboard music card owns the track tint across its full card surface", async () => {
  document.documentElement.dataset.scheme = "dark"
  const now = Date.now()
  const baseMusic = buildMusicPlayer({ nowMs: now })
  const mounted = render(
    <main
      class="platform"
      style={{ width: 1024, height: 600, padding: 0 }}
    >
      <IdleDashboard
        now={now}
        clock={{
          timeZone: "America/Chicago",
          isTwelveHour: true,
          isNumericDate: false,
        }}
        agenda={{ events: [] }}
        musicPlayer={{
          data: {
            ...baseMusic,
            current: {
              ...defined(baseMusic.current),
              queueItemId: "idle-artwork-red",
              artworkPath: "/music-artwork-red.svg",
            },
          },
          layout: "side-by-side",
          isLyricsTabVisible: true,
          playedRowCount: 2,
          isControlEnabled: true,
          onAction: async () => undefined,
        }}
      />
    </main>,
  )
  await document.fonts.ready
  const card = await waitFor(() =>
    defined(
      mounted.container.querySelector<HTMLElement>(
        ".idle-dashboard-music",
      ),
    ),
  )
  const inner = defined(
    card.querySelector<HTMLElement>(".compact-music"),
  )
  await waitFor(() =>
    expect(
      getComputedStyle(card).getPropertyValue(
        "--music-accent",
      ),
    ).toMatch(/rgb\(/),
  )
  expect(getComputedStyle(card).backgroundImage).toContain(
    "gradient",
  )
  expect(getComputedStyle(inner).backgroundImage).toBe(
    "none",
  )
})
