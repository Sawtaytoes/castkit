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
