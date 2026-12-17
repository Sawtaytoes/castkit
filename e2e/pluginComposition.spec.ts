import { expect, type Page, test } from "@playwright/test"
import { createPluginArchive } from "../packages/server/src/platform/plugins/__fixtures__/packageArchive.ts"
import { buildMusicPlayer } from "../packages/slatecast/src/__fixtures__/buildMusicPlayer.ts"

const ACCOUNT_COUNT = 8

// Rows flow into as many columns as fit, and rows that do not fit are hidden
// behind a count, like an account list that never scrolls.
const accountListView = `
export const mount = (element) => {
  element.style.cssText = "display:block;height:100%;overflow:hidden";
  const list = document.createElement("div");
  list.style.cssText = "display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:8px 24px;align-content:start;height:100%;overflow:hidden";
  const more = document.createElement("p");
  more.className = "account-more";
  more.style.cssText = "grid-column:1/-1;margin:0;font-size:12px";
  const draw = () => {
    list.replaceChildren();
    for (let index = 1; index <= ${ACCOUNT_COUNT}; index += 1) {
      const row = document.createElement("article");
      row.className = "account-row";
      row.style.cssText = "height:54px;display:grid;align-content:center;gap:6px";
      const name = document.createElement("strong");
      name.textContent = "Account " + index;
      const bar = document.createElement("div");
      bar.style.cssText = "height:8px;border-radius:8px;background:linear-gradient(90deg,#4ec9b0 " + index * 11 + "%,#080e16 0)";
      row.append(name, bar);
      list.append(row);
    }
    let hidden = 0;
    while (list.scrollHeight > list.clientHeight + 1 && list.querySelector("article")) {
      if (!more.isConnected) list.append(more);
      list.querySelectorAll("article")[list.querySelectorAll("article").length - 1].remove();
      hidden += 1;
      more.textContent = hidden + " more accounts";
    }
  };
  element.append(list);
  const observer = new ResizeObserver(draw);
  observer.observe(element);
  draw();
  return { update() {}, destroy() { observer.disconnect(); list.remove(); } };
};`

const readPanels = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll(".platform-panel"))
      .filter((panel) => panel.checkVisibility())
      .map((panel) => {
        const bounds = panel.getBoundingClientRect()
        return {
          spec: panel.getAttribute("data-spec"),
          left: Math.round(bounds.left),
          top: Math.round(bounds.top),
          width: Math.round(bounds.width),
          height: Math.round(bounds.height),
        }
      }),
  )

const expectSettled = async (page: Page) => {
  const reads = { previous: "" }
  await expect
    .poll(async () => {
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() => resolve()),
            ),
          ),
      )
      const current = JSON.stringify(await readPanels(page))
      const isStable = current === reads.previous
      reads.previous = current
      return (
        isStable &&
        (await page.evaluate(
          () =>
            !document
              .getAnimations()
              .some(
                (animation) =>
                  animation.playState === "running" &&
                  Number.isFinite(
                    animation.effect?.getComputedTiming()
                      .endTime,
                  ),
              ),
        ))
      )
    })
    .toBe(true)
}

// A runtime plugin's content is unknown to the composition. On a wide short
// window it must not become a thin strip that hides its own rows.
test("a wide short overview sets a runtime plugin panel beside points and music", async ({
  page,
}, testInfo) => {
  const capture = async (name: string) => {
    if (testInfo.project.name === "chromium-narrow")
      await page.screenshot({
        path: `__screenshots__/wide-short-overview/${name}.png`,
      })
  }
  const request = page.request
  expect(
    (
      await request.post("/api/access/login", {
        data: { pin: "2468" },
      })
    ).ok(),
  ).toBe(true)
  const inspected = await request.post(
    "/api/manage/platform/plugin-packages/inspect-file",
    {
      data: createPluginArchive({
        manifest: {
          id: "example.accounts",
          name: "Example accounts",
          version: "1.0.0",
          apiVersion: 1,
          adapters: [],
          viewSpecs: [
            {
              id: "example-accounts",
              name: "Example accounts",
              description:
                "A list that hides rows it cannot fit",
              inputs: [],
              settings: [],
              renderers: ["browser"],
              browserEntry: "dist/browser/view.js",
            },
          ],
        },
        files: { "dist/browser/view.js": accountListView },
      }),
      headers: { "Content-Type": "application/gzip" },
    },
  )
  expect(inspected.ok(), await inspected.text()).toBe(true)
  const installed = await request.post(
    "/api/manage/platform/plugin-packages/install",
    {
      data: {
        inspectionId: (await inspected.json()).inspectionId,
      },
    },
  )
  expect(installed.ok(), await installed.text()).toBe(true)
  const channels = [
    {
      id: "wide-short-music",
      type: "music-player.v1",
      data: buildMusicPlayer({ nowMs: Date.now() }),
    },
    {
      id: "wide-short-points",
      type: "kids-points.v1",
      data: {
        kids: ["Robin", "Sky", "Quinn"].map((name) => ({
          id: name,
          name,
          pointsToday: 0,
          goal: 500,
        })),
      },
    },
  ]
  for (const channel of channels) {
    expect(
      (
        await request.post(
          "/api/manage/platform/channels",
          {
            data: {
              id: channel.id,
              name: channel.id,
              sourceId: "events",
              type: channel.type,
              settings: {
                actions: ["play_pause", "next", "previous"],
                commandTopic: `castkit/channels/${channel.id}/command`,
              },
            },
          },
        )
      ).ok(),
    ).toBe(true)
    expect(
      (
        await request.post("/__test__/mqtt", {
          data: {
            topic: `castkit/channels/${channel.id}/set`,
            payload: channel.data,
          },
        })
      ).ok(),
    ).toBe(true)
  }
  expect(
    (
      await request.post("/api/manage/platform/views", {
        data: {
          id: "wide-short-desk",
          name: "Desk overview",
          layout: "adaptive",
          theme: "dark",
          access: "public",
          isControlEnabled: true,
          isActiveOnly: true,
          panels: [
            {
              id: "accounts",
              specId: "example-accounts",
              bindings: {},
              settings: { priority: 1 },
            },
            {
              id: "points",
              specId: "kids-points",
              bindings: { data: "wide-short-points" },
              settings: {
                scanSeconds: 15,
                isPersistentSummary: true,
              },
            },
            {
              id: "music",
              specId: "music-player",
              bindings: { data: "wide-short-music" },
              settings: {
                presentation: "compact",
                priority: 0,
              },
            },
          ],
        },
      })
    ).ok(),
  ).toBe(true)
  const originalViewport = page.viewportSize()
  if (!originalViewport)
    throw new Error("Missing test viewport")
  await page.goto("/view/wide-short-desk")
  // The desk window, then the same window with its menu bar showing.
  for (const height of [600, 574]) {
    await page.setViewportSize({ width: 1024, height })
    await expect(
      page.getByRole("button", {
        name: "Open full music player and queue",
      }),
    ).toBeVisible()
    await expectSettled(page)
    await capture(`desk-1024x${height}`)
    const panels = await readPanels(page)
    expect(panels.map((panel) => panel.spec)).toEqual([
      "example-accounts",
      "kids-points",
      "music-player",
    ])
    expect(
      new Set(panels.map((panel) => panel.top)).size,
    ).toBe(1)
    for (const panel of panels)
      expect(panel.height).toBeGreaterThan(height * 0.8)
    await expect(page.locator(".account-row")).toHaveCount(
      ACCOUNT_COUNT,
    )
    await expect(page.locator(".account-more")).toHaveCount(
      0,
    )
    expect(
      await page.locator(".compact-music-row").count(),
    ).toBeGreaterThanOrEqual(8)
  }
  await page.setViewportSize(originalViewport)
})
