import {
  render,
  screen,
  within,
} from "@testing-library/preact"
import userEvent from "@testing-library/user-event"
import type { JSX } from "preact"
import { expect, test, vi } from "vitest"
import {
  createServersAttentionFixture,
  createServersHealthyFixture,
} from "./__fixtures__/serversFixture.ts"
import { CompositionNavigation } from "./CompositionNavigation.ts"
import { DisplayPropertiesContext } from "./displayProperties.ts"
import { ServersView } from "./ServersView.tsx"

const now = Date.parse("2026-12-16T14:30:30Z")

const renderInsidePanel = (ui: JSX.Element) =>
  render(
    <main class="platform">
      <section class="platform-panel">{ui}</section>
    </main>,
  )

test("renders Option A grouped cards, two-row SMT strips, compact rows, and all-clear notice", () => {
  renderInsidePanel(
    <ServersView
      data={createServersHealthyFixture(now)}
      settings={{ presentation: "overview" }}
      now={now}
    />,
  )

  expect(
    screen.getByText(/Nothing needs attention\./),
  ).toBeVisible()
  expect(
    screen.getByText(
      /4 Info alerts across reporting hosts/,
    ),
  ).toBeVisible()
  expect(
    screen.getByText(
      "11 of 32 cores · 2 with both threads",
    ),
  ).toBeVisible()
  expect(
    screen.getByText("3 of 8 cores · no SMT"),
  ).toBeVisible()
  expect(
    screen.getByRole("img", {
      name: "Primary NAS primary CPU threads",
    }),
  ).toBeVisible()
  expect(
    screen.getByRole("img", {
      name: "Primary NAS secondary SMT threads",
    }),
  ).toBeVisible()
  expect(
    screen.queryByRole("img", {
      name: "Backup NAS secondary SMT threads",
    }),
  ).toBeNull()
  expect(screen.getByText("est., planned")).toBeVisible()
  expect(screen.getByText("Off")).toBeVisible()

  const compactGroup = screen.getByRole("region", {
    name: "Single-board computers",
  })
  expect(
    within(compactGroup).getByText("DNS Node"),
  ).toBeVisible()
  expect(
    within(compactGroup).getByText("49 °C"),
  ).toBeVisible()
})

test("opens a host focus view from an attention item, labels info alerts as Info, switches tabs, and returns", async () => {
  const user = userEvent.setup()
  renderInsidePanel(
    <ServersView
      data={createServersAttentionFixture(now)}
      settings={{ presentation: "overview" }}
      now={now}
    />,
  )

  const cpuAlertButton = screen.getByRole("button", {
    name: /Primary NAS CPU overloaded/i,
  })
  expect(cpuAlertButton).toBeVisible()
  expect(
    screen.getByRole("button", {
      name: /Primary NAS pool media is 96% full/i,
    }),
  ).toBeVisible()

  await user.click(cpuAlertButton)

  expect(
    screen.getByText("Threads on each physical core"),
  ).toBeVisible()
  expect(screen.getByText("Thread A")).toBeVisible()
  expect(screen.getByText("Thread B")).toBeVisible()
  expect(
    screen.getByRole("img", {
      name: "Primary NAS CPU load per core history",
    }),
  ).toBeVisible()
  const infoAlertRow = screen
    .getByText("App updates are available.")
    .closest("li")
  expect(infoAlertRow).not.toBeNull()
  expect(
    within(infoAlertRow as HTMLElement).getByText("Info"),
  ).toBeVisible()
  expect(
    within(infoAlertRow as HTMLElement).queryByText(
      "Not reporting yet",
    ),
  ).toBeNull()

  await user.click(
    screen.getByRole("button", { name: "Backup NAS" }),
  )
  expect(
    screen.getByText("3 of 8 cores · no SMT"),
  ).toBeVisible()
  expect(screen.queryByText("Thread B")).toBeNull()

  await user.click(
    screen.getByRole("button", { name: "All servers" }),
  )
  expect(
    screen.getByRole("region", { name: "Servers" }),
  ).toBeVisible()
})

test("compact attention alerts notify CompositionNavigation when drilling in and out", async () => {
  const user = userEvent.setup()
  const navigate = vi.fn(
    (update: () => void, _isDetail: boolean) => update(),
  )
  const release = vi.fn()
  renderInsidePanel(
    <CompositionNavigation.Provider
      value={{
        navigate,
        release,
        isDetailFocused: true,
      }}
    >
      <ServersView
        data={createServersAttentionFixture(now)}
        settings={{ presentation: "alerts" }}
        now={now}
      />
    </CompositionNavigation.Provider>,
  )

  expect(screen.getByText("Servers")).toBeVisible()
  const alertRow = screen.getByRole("button", {
    name: /Primary NAS CPU overloaded/i,
  })
  expect(alertRow).toBeVisible()

  await user.click(alertRow)
  expect(navigate).toHaveBeenCalledWith(
    expect.any(Function),
    true,
  )
  expect(
    screen.getByRole("button", { name: "Alerts" }),
  ).toBeVisible()

  await user.click(
    screen.getByRole("button", { name: "Alerts" }),
  )
  expect(navigate).toHaveBeenCalledWith(
    expect.any(Function),
    false,
  )
})

test("overrides stale live ageLabel, avoids tinting usedPercentOnly memory bars, marks offline compact power supply as dash, and respects non-interactive displays", () => {
  const staleTime = Date.parse("2026-12-16T13:45:00Z")
  const fixture = createServersHealthyFixture(now)
  const hosts = [
    {
      ...fixture.hosts[0],
      updatedAt: new Date(staleTime).toISOString(),
      ageLabel: "live · 8:30 AM",
    },
    {
      ...fixture.hosts[1],
      memory: {
        totalGiB: 32,
        usedPercentOnly: 92,
      },
    },
    {
      id: "sbc-offline",
      name: "Offline Node",
      group: "Single-board computers",
      presentation: "compact-row" as const,
      isOffline: true,
      offlineLabel: "Off",
    },
  ]

  renderInsidePanel(
    <DisplayPropertiesContext.Provider
      value={{
        delivery: "browser",
        repaint: "instant",
        hasTouch: false,
      }}
    >
      <ServersView
        data={{ hosts }}
        settings={{ presentation: "overview" }}
        now={now}
      />
    </DisplayPropertiesContext.Provider>,
  )

  expect(screen.getByText("46m ago")).toBeVisible()
  expect(screen.queryByText("live · 8:30 AM")).toBeNull()
  expect(screen.queryByRole("button")).toBeNull()

  const backupCard = screen
    .getByText("Backup NAS")
    .closest("article")
  expect(backupCard).not.toBeNull()
  const memoryFill = (backupCard as HTMLElement)
    .querySelectorAll(".servers-bar-fill")
    .item(1)
  expect(memoryFill?.getAttribute("data-intent")).toBeNull()

  const offlineRow = screen
    .getByText("Offline Node")
    .closest("tr")
  expect(offlineRow).not.toBeNull()
  const cells = within(
    offlineRow as HTMLElement,
  ).getAllByRole("cell")
  expect(cells[6]?.textContent).toBe("—")
})

test("opens focus when clicking a metric bar, keeps CPU temp tile neutral during disk temp alerts, uses phrasing inside alert buttons, and marks label-only sub-reading age stale", async () => {
  const user = userEvent.setup()
  const fixture = createServersHealthyFixture(now)
  const diskHotHost = {
    ...fixture.hosts[0],
    temperatureC: 52,
    temperatureAgeLabel: "45m ago",
    diskMaxTempC: 58,
    pools: [
      {
        name: "media",
        usedPercent: 70,
        isHealthy: false,
        statusText: "   ",
      },
    ],
  }

  const { unmount } = renderInsidePanel(
    <ServersView
      data={{ hosts: [diskHotHost] }}
      settings={{ presentation: "alerts" }}
      now={now}
    />,
  )
  const alertButtons = screen.getAllByRole("button")
  expect(alertButtons.length).toBeGreaterThan(0)
  for (const button of alertButtons) {
    expect(button.querySelector("div")).toBeNull()
  }
  unmount()

  renderInsidePanel(
    <ServersView
      data={{ hosts: [diskHotHost] }}
      settings={{ presentation: "overview" }}
      now={now}
    />,
  )

  const primaryCard = screen
    .getByText("Primary NAS")
    .closest("article")
  expect(primaryCard).not.toBeNull()
  const firstBar = (
    primaryCard as HTMLElement
  ).querySelector(".servers-bar")
  expect(firstBar).not.toBeNull()
  ;(firstBar as HTMLElement).scrollIntoView({
    block: "center",
  })
  const barRect = (
    firstBar as HTMLElement
  ).getBoundingClientRect()
  const hitTarget = document.elementFromPoint(
    barRect.left + barRect.width / 2,
    barRect.top + barRect.height / 2,
  )
  expect(hitTarget).toBeInstanceOf(HTMLButtonElement)
  expect(hitTarget?.className).toContain(
    "servers-card-trigger",
  )
  await user.click(hitTarget as HTMLElement)

  expect(
    screen.getByText("Threads on each physical core"),
  ).toBeVisible()
  const cpuTempTile = screen
    .getByText("CPU temperature")
    .closest(".servers-stat-tile")
  expect(cpuTempTile).not.toBeNull()
  expect(cpuTempTile?.getAttribute("data-level")).toBeNull()

  const staleTempAge = screen.getByText("45m ago")
  expect(staleTempAge.getAttribute("data-stale")).toBe(
    "true",
  )
  expect(
    screen.getByText(/Pool status degraded/),
  ).toBeVisible()
  const poolRow = screen
    .getByText("media")
    .closest(".servers-pool-row")
  expect(poolRow).not.toBeNull()
  expect(
    within(poolRow as HTMLElement).getByText(/degraded/),
  ).toBeVisible()
})

test("overrides stale host updatedAt on focus sub-readings, overrides shorter baked stale labels, keeps fresh relative labels non-stale, ignores blank labels, and keeps offline CPU temperature tiles neutral", async () => {
  const user = userEvent.setup()
  const fourHoursAgo = now - 4 * 60 * 60 * 1000
  const fixture = createServersHealthyFixture(now)
  const staleLiveHost = {
    ...fixture.hosts[0],
    updatedAt: new Date(fourHoursAgo).toISOString(),
    ageLabel: "12m ago",
    power: {
      watts: 351,
      methodLabel: "IPMI",
      ageLabel: "live · 8:30 AM",
    },
    temperatureC: 66,
    temperatureAgeLabel: "live · 8:30 AM",
  }
  const offlineHotHost = {
    ...fixture.hosts[1],
    isOffline: true,
    offlineLabel: "Off",
    temperatureC: 94,
    temperatureAgeLabel: "2m ago",
    ageLabel: "   ",
  }
  const labelOnlyHost = {
    ...fixture.hosts[2],
    updatedAt: undefined,
    ageLabel: "2m ago",
  }

  renderInsidePanel(
    <ServersView
      data={{
        hosts: [
          staleLiveHost,
          offlineHotHost,
          labelOnlyHost,
        ],
      }}
      settings={{ presentation: "overview" }}
      now={now}
    />,
  )

  const backupCard = screen
    .getByText("Backup NAS")
    .closest("article")
  expect(backupCard).not.toBeNull()
  expect(
    within(backupCard as HTMLElement).getByText("2m ago"),
  ).toHaveAttribute("data-stale", "false")

  const computeCard = screen
    .getByText("Compute Node")
    .closest("article")
  expect(computeCard).not.toBeNull()
  expect(
    within(computeCard as HTMLElement).getByText("2m ago"),
  ).toHaveAttribute("data-stale", "false")

  await user.click(
    screen.getByRole("button", {
      name: "Inspect Primary NAS",
    }),
  )
  const loadTile = screen
    .getByText("CPU load (15 min)")
    .closest(".servers-stat-tile")
  expect(loadTile).not.toBeNull()
  expect(
    within(loadTile as HTMLElement).getByText("4h ago"),
  ).toHaveAttribute("data-stale", "true")

  const powerTile = screen
    .getByText("Power")
    .closest(".servers-stat-tile")
  expect(powerTile).not.toBeNull()
  expect(
    within(powerTile as HTMLElement).getByText("4h ago"),
  ).toHaveAttribute("data-stale", "true")

  const tempTile = screen
    .getByText("CPU temperature")
    .closest(".servers-stat-tile")
  expect(tempTile).not.toBeNull()
  expect(
    within(tempTile as HTMLElement).getByText("4h ago"),
  ).toHaveAttribute("data-stale", "true")

  await user.click(
    screen.getByRole("button", { name: "Backup NAS" }),
  )
  const offlineTempTile = screen
    .getByText("CPU temperature")
    .closest(".servers-stat-tile")
  expect(offlineTempTile).not.toBeNull()
  expect(
    offlineTempTile?.getAttribute("data-level"),
  ).toBeNull()
  expect(
    within(offlineTempTile as HTMLElement).getByText(
      "2m ago",
    ),
  ).toHaveAttribute("data-stale", "false")
})

test("renders custom CPU Watch state, focus chart line, and boundary handling on non-SMT hosts", async () => {
  const user = userEvent.setup()
  const fixture = createServersHealthyFixture(now)
  const nonSmtBusyHost = {
    ...fixture.hosts[1],
    cores: 4,
    hasSmt: false,
    cpu: {
      load15: 3.2,
      busyPercent: 72,
      loadHistory: [
        { time: "10 AM", loadPerCore: 0.4 },
        { time: "11 AM", loadPerCore: 0.8 },
      ],
    },
  }

  const { unmount } = renderInsidePanel(
    <ServersView
      data={{ hosts: [nonSmtBusyHost] }}
      settings={{
        presentation: "overview",
        loadWatchPerCore: 0.75,
        loadAttentionPerThread: 1,
      }}
      now={now}
    />,
  )

  expect(
    screen.getByText("Backup NAS CPU busy"),
  ).toBeVisible()
  const card = screen
    .getByText("Backup NAS")
    .closest("article")
  expect(card).not.toBeNull()
  expect(card?.getAttribute("data-level")).toBe("watch")
  const loadBar = (card as HTMLElement).querySelector(
    ".servers-bar",
  )
  expect(
    loadBar
      ?.querySelector(".servers-bar-fill")
      ?.getAttribute("data-intent"),
  ).toBe("watch")
  expect(
    loadBar?.querySelector(".servers-bar-tick"),
  ).not.toBeNull()

  await user.click(
    screen.getByRole("button", {
      name: "Inspect Backup NAS",
    }),
  )
  const loadTile = screen
    .getByText("CPU load (15 min)")
    .closest(".servers-stat-tile")
  expect(loadTile?.getAttribute("data-level")).toBe("watch")
  expect(
    screen.getByText("0.75 per core: Watch"),
  ).toBeVisible()
  unmount()

  renderInsidePanel(
    <ServersView
      data={{ hosts: [nonSmtBusyHost] }}
      settings={{
        presentation: "overview",
        loadWatchPerCore: 1,
        loadAttentionPerThread: 1,
      }}
      now={now}
    />,
  )
  const defaultCard = screen
    .getByText("Backup NAS")
    .closest("article")
  expect(defaultCard?.getAttribute("data-level")).toBe("ok")
  expect(
    (defaultCard as HTMLElement)
      .querySelector(".servers-bar")
      ?.querySelector(".servers-bar-tick"),
  ).toBeNull()

  await user.click(
    screen.getByRole("button", {
      name: "Inspect Backup NAS",
    }),
  )
  expect(screen.queryByText(/per core: Watch/)).toBeNull()
  expect(
    screen.getByText("1.0 per core: Attention"),
  ).toBeVisible()
})
