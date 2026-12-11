import type { ContractData } from "@castkit/sdk/contracts"
import {
  render,
  screen,
  waitFor,
} from "@testing-library/preact"
import userEvent from "@testing-library/user-event"
import { afterEach, expect, test, vi } from "vitest"
import { buildMusicPlayer } from "../__fixtures__/buildMusicPlayer.ts"
import { pointsOverviewFixture } from "./__fixtures__/pointsOverview.ts"
import { DisplayComposition } from "./PlatformApp.tsx"
import "../styles.css"
import "./platform.css"

const IMAGE_BYTES = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWNgYGAAAAAEAAGjChXjAAAAAElFTkSuQmCC",
  ),
  (character) => character.charCodeAt(0),
)

afterEach(() => vi.restoreAllMocks())

const mockCameraFetch = () =>
  vi.spyOn(window, "fetch").mockImplementation(
    async () =>
      new Response(IMAGE_BYTES, {
        headers: { "Content-Type": "image/png" },
      }),
  )

const withCameraAlertAndAnnouncements = ({
  cameraAlert,
  announcement,
  musicOverride,
  repaint = "instant",
}: {
  cameraAlert?: ContractData["camera-alert.v1"]
  announcement?: ContractData["announcements.v1"]["current"]
  musicOverride?: Partial<ContractData["music-player.v1"]>
  repaint?: "instant" | "fast" | "slow"
} = {}) => {
  const base = pointsOverviewFixture({ hasMusic: true })
  const baseMusic = base.channels.music
    ?.data as ContractData["music-player.v1"]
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
          settings: { focusSeconds: 8 },
        },
        {
          id: "entrance-alert",
          specId: "camera-alert",
          bindings: {
            data: "entrance-camera",
            alert: "entrance-trigger",
          },
          settings: {
            label: "Entrance",
            snapshotIntervalSeconds: 60,
          },
        },
      ],
    },
    panelActivity: {
      ...base.panelActivity,
      announcements: false,
      "entrance-alert": false,
    },
    channels: {
      ...base.channels,
      ...(base.channels.music && musicOverride
        ? {
            music: {
              ...base.channels.music,
              data: { ...baseMusic, ...musicOverride },
            },
          }
        : {}),
      announcements: {
        id: "announcements",
        type: "announcements.v1" as const,
        status: "ready" as const,
        data: announcement ? { current: announcement } : {},
      },
      "entrance-camera": {
        id: "entrance-camera",
        type: "cameras.v1" as const,
        status: "ready" as const,
        data: {
          cameras: [
            {
              id: "camera.entrance",
              name: "Entrance",
              url: "/api/platform/channels/entrance/media/camera.entrance",
            },
          ],
        } satisfies ContractData["cameras.v1"],
      },
      "entrance-trigger": {
        id: "entrance-trigger",
        type: "camera-alert.v1" as const,
        status: "ready" as const,
        data: cameraAlert ?? { isActive: false },
      },
    },
  }
}

test("camera alert overlay stays unmounted when idle, takes priority over announcement text and song focus when active, and clears cleanly", async () => {
  const fetchSpy = mockCameraFetch()
  const mounted = render(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={withCameraAlertAndAnnouncements()}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  await document.fonts.ready

  // When idle, the overlay is unmounted and does not fetch camera media or claim a panel slot.
  expect(
    mounted.container.querySelector(
      ".camera-alert-overlay",
    ),
  ).toBeNull()
  expect(
    mounted.container.querySelectorAll(
      "[data-spec='camera-alert']",
    ),
  ).toHaveLength(0)
  expect(fetchSpy).not.toHaveBeenCalled()

  // Show an announcement first.
  mounted.rerender(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={withCameraAlertAndAnnouncements({
          announcement: {
            id: "ann-before",
            message: "Dinner is ready.",
            target: "All Speakers",
            atMs: Date.now(),
          },
        })}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  await waitFor(() =>
    expect(
      screen.getByText("Dinner is ready."),
    ).toBeVisible(),
  )

  // A priority camera alert immediately replaces the announcement.
  const alertTime = Date.now()
  mounted.rerender(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={withCameraAlertAndAnnouncements({
          announcement: {
            id: "ann-before",
            message: "Dinner is ready.",
            target: "All Speakers",
            atMs: alertTime,
          },
          cameraAlert: {
            isActive: true,
            id: "door-1",
            reason: "person",
            atMs: alertTime,
            durationSeconds: 30,
          },
        })}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  await waitFor(
    () =>
      expect(
        screen.getByRole("img", {
          name: "Entrance camera",
        }),
      ).toBeVisible(),
    { timeout: 4000 },
  )
  expect(
    mounted.container.querySelector(
      ".announcement-spotlight",
    ),
  ).toBeNull()

  // A new announcement and new song arriving during the camera alert stay suppressed below the camera.
  const songTwo = buildMusicPlayer({
    nowMs: Date.now(),
    currentIndex: 13,
  })
  mounted.rerender(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={withCameraAlertAndAnnouncements({
          musicOverride: songTwo,
          announcement: {
            id: "ann-during",
            message: "Someone is at the door.",
            target: "All Speakers",
            atMs: Date.now(),
          },
          cameraAlert: {
            isActive: true,
            id: "door-1",
            reason: "person",
            atMs: alertTime,
            durationSeconds: 30,
          },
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
    screen.getByRole("img", { name: "Entrance camera" }),
  ).toBeVisible()
  expect(
    mounted.container.querySelector(
      ".announcement-spotlight",
    ),
  ).toBeNull()
  expect(
    mounted.container.querySelector(
      ".music-track-spotlight",
    ),
  ).toBeNull()

  // Clearing the trigger removes the overlay cleanly.
  mounted.rerender(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={withCameraAlertAndAnnouncements({
          musicOverride: songTwo,
          cameraAlert: { isActive: false, id: "door-1" },
        })}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  await waitFor(() =>
    expect(
      mounted.container.querySelector(
        ".camera-alert-overlay",
      ),
    ).toBeNull(),
  )
})

test("camera alert overlay supports dismiss button, Escape, reopening on a new alert id, and skips slow displays", async () => {
  mockCameraFetch()
  const now = Date.now()
  const mounted = render(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={withCameraAlertAndAnnouncements({
          cameraAlert: {
            isActive: true,
            id: "door-dismiss-1",
            atMs: now,
            durationSeconds: 30,
          },
        })}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  await waitFor(
    () =>
      expect(
        screen.getByRole("button", {
          name: "Dismiss Entrance",
        }),
      ).toBeVisible(),
    { timeout: 4000 },
  )
  await userEvent.click(
    screen.getByRole("button", {
      name: "Dismiss Entrance",
    }),
  )
  await waitFor(() =>
    expect(
      mounted.container.querySelector(
        ".camera-alert-overlay",
      ),
    ).toBeNull(),
  )

  // A subsequent alert with a new id opens again and can be dismissed with Escape.
  mounted.rerender(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={withCameraAlertAndAnnouncements({
          cameraAlert: {
            isActive: true,
            id: "door-dismiss-2",
            atMs: Date.now(),
            durationSeconds: 30,
          },
        })}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  await waitFor(() =>
    expect(
      mounted.container.querySelector(
        ".camera-alert-overlay",
      ),
    ).not.toBeNull(),
  )
  await userEvent.keyboard("{Escape}")
  await waitFor(() =>
    expect(
      mounted.container.querySelector(
        ".camera-alert-overlay",
      ),
    ).toBeNull(),
  )

  // Slow displays exclude camera alert overlays.
  mounted.rerender(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={withCameraAlertAndAnnouncements({
          repaint: "slow",
          cameraAlert: {
            isActive: true,
            id: "door-slow",
            atMs: Date.now(),
            durationSeconds: 30,
          },
        })}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  expect(
    mounted.container.querySelector(
      ".camera-alert-overlay",
    ),
  ).toBeNull()
})

test("camera alert overlay stays mounted across duration extensions, auto-expires, reopens on a new timestamp, and supports fast displays", async () => {
  const fetchSpy = mockCameraFetch()
  const startTime = Date.now()
  const mounted = render(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={withCameraAlertAndAnnouncements({
          repaint: "fast",
          cameraAlert: {
            isActive: true,
            id: "entrance-static",
            reason: "person",
            atMs: startTime,
            durationSeconds: 30,
          },
        })}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  await document.fonts.ready
  await waitFor(
    () =>
      expect(
        screen.getByRole("img", {
          name: "Entrance camera",
        }),
      ).toBeVisible(),
    { timeout: 4000 },
  )
  await waitFor(() =>
    expect(
      mounted.container
        .querySelector(".camera-alert-overlay")
        ?.getAttribute("data-phase"),
    ).toBe("holding"),
  )
  expect(fetchSpy).toHaveBeenCalledTimes(1)

  // Extending the hold duration keeps the overlay in holding without remounting or refetching.
  mounted.rerender(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={withCameraAlertAndAnnouncements({
          repaint: "fast",
          cameraAlert: {
            isActive: true,
            id: "entrance-static",
            reason: "person",
            atMs: startTime,
            durationSeconds: 120,
          },
        })}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  await new Promise<void>((resolve) =>
    window.setTimeout(resolve, 80),
  )
  expect(
    mounted.container
      .querySelector(".camera-alert-overlay")
      ?.getAttribute("data-phase"),
  ).toBe("holding")
  expect(fetchSpy).toHaveBeenCalledTimes(1)

  // A short hold auto-expires cleanly.
  const shortStart = Date.now()
  mounted.rerender(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={withCameraAlertAndAnnouncements({
          repaint: "fast",
          cameraAlert: {
            isActive: true,
            id: "entrance-static",
            reason: "person",
            atMs: shortStart,
            durationSeconds: 0.15,
          },
        })}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  await waitFor(
    () =>
      expect(
        mounted.container.querySelector(
          ".camera-alert-overlay",
        ),
      ).toBeNull(),
    { timeout: 2000 },
  )

  // A repeat alert reusing the same static id with a fresh timestamp reopens cleanly.
  mounted.rerender(
    <main class="platform" data-device="true">
      <DisplayComposition
        snapshot={withCameraAlertAndAnnouncements({
          repaint: "fast",
          cameraAlert: {
            isActive: true,
            id: "entrance-static",
            reason: "person",
            atMs: Date.now() + 10,
            durationSeconds: 30,
          },
        })}
        isConnected
        onAction={async () => undefined}
      />
    </main>,
  )
  await waitFor(
    () =>
      expect(
        mounted.container.querySelector(
          ".camera-alert-overlay",
        ),
      ).not.toBeNull(),
    { timeout: 2000 },
  )
})
