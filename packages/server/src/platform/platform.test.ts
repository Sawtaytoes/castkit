import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Hono } from "hono"
import {
  afterEach,
  describe,
  expect,
  test,
  vi,
} from "vitest"
import {
  createPlatform,
  type Platform,
} from "./platform.ts"
import { attachPlatformRoutes } from "./platformRoutes.ts"
import { createPlatformStore } from "./platformStore.ts"

const runtimes = new Set<Platform>()
const directories = new Set<string>()
afterEach(() => {
  runtimes.forEach((runtime) => {
    runtime.dispose()
  })
  runtimes.clear()
  directories.forEach((directory) => {
    rmSync(directory, { recursive: true, force: true })
  })
  directories.clear()
})
const createFixture = async () => {
  const directory = mkdtempSync(
    join(tmpdir(), "castkit-platform-"),
  )
  directories.add(directory)
  const file = join(directory, "platform.json")
  const publisher = {
    isEnabled: false,
    isConnected: false,
    whenConnected: async () => {},
    whenSettled: async () => {},
    publish: vi.fn(async () => {}),
    subscribe: vi.fn(async () => {}),
    close: async () => {},
  }
  const platform = await createPlatform({ file, publisher })
  runtimes.add(platform)
  const app = new Hono()
  attachPlatformRoutes({ app, platform })
  const request = (
    path: string,
    method = "GET",
    data?: unknown,
    cookie?: string,
  ) =>
    app.request(path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(data ? { body: JSON.stringify(data) } : {}),
    })
  const setup = await request("/api/access/setup", "POST", {
    setupToken: platform.store.get().setupToken,
    pin: "123456",
  })
  const cookie =
    setup.headers.get("set-cookie")?.split(";")[0] ?? ""
  const save = (collection: string, data: unknown) =>
    request(
      `/api/manage/platform/${collection}`,
      "POST",
      data,
      cookie,
    )
  await save("sources", {
    id: "events",
    name: "Events",
    adapter: "mqtt",
    settings: {},
    isEnabled: true,
  })
  await save("channels", {
    id: "printers/workbench",
    name: "Printers",
    sourceId: "events",
    type: "printers.v1",
    settings: {},
  })
  const view = {
    id: "workbench",
    name: "Workbench",
    layout: "single",
    theme: "dark",
    access: "public",
    isControlEnabled: false,
    panels: [
      {
        id: "printers",
        specId: "printer-status",
        bindings: { data: "printers/workbench" },
        settings: {},
      },
    ],
  }
  await save("views", view)
  return {
    platform,
    publisher,
    app,
    request,
    save,
    cookie,
    file,
    view,
  }
}

test("an intended viewport survives saving and reload and can be removed", async () => {
  const fixture = await createFixture()
  const intendedViewport = { width: 200, height: 200 }
  const save = (value: unknown) =>
    fixture.request(
      "/api/manage/platform/views/workbench",
      "PUT",
      value,
      fixture.cookie,
    )
  expect(
    (await save({ ...fixture.view, intendedViewport }))
      .status,
  ).toBe(200)
  expect(
    createPlatformStore({ file: fixture.file }).get()
      .views[0]?.intendedViewport,
  ).toEqual(intendedViewport)
  const response = await fixture.request(
    "/api/manage/platform",
    "GET",
    undefined,
    fixture.cookie,
  )
  expect(
    (await response.json()).views[0].intendedViewport,
  ).toEqual(intendedViewport)
  const readListedSizes = async () =>
    (await (await fixture.request("/api/views")).json())
      .views[0].displaySizes
  expect(await readListedSizes()).toEqual([
    intendedViewport,
  ])
  expect((await save(fixture.view)).status).toBe(200)
  expect(await readListedSizes()).toEqual([])
  expect(
    createPlatformStore({ file: fixture.file }).get()
      .views[0]?.intendedViewport,
  ).toBeUndefined()
})

describe("platform access and saved compositions", () => {
  test("the public page list names each screen's views so a picker can group them", async () => {
    const fixture = await createFixture()
    expect(
      (
        await fixture.save("screens", {
          id: "office",
          name: "Office",
          defaultViewId: "workbench",
          viewIds: ["workbench"],
          access: "public",
        })
      ).status,
    ).toBe(201)
    const listed = await fixture.request("/api/views")
    expect(await listed.json()).toEqual({
      views: [
        {
          id: "workbench",
          name: "Workbench",
          access: fixture.view.access,
          displaySizes: [],
        },
      ],
      screens: [
        {
          id: "office",
          name: "Office",
          access: "public",
          viewIds: ["workbench"],
          displaySizes: [],
        },
      ],
    })
  })
  test("changing the management PIN revokes persistent sessions", async () => {
    const fixture = await createFixture()
    const changed = await fixture.request(
      "/api/access/change-pin",
      "POST",
      { currentPin: "123456", newPin: "654321" },
      fixture.cookie,
    )
    expect(changed.status).toBe(200)
    expect(
      (
        await fixture.request(
          "/api/manage/platform",
          "GET",
          undefined,
          fixture.cookie,
        )
      ).status,
    ).toBe(401)
    const cookie = changed.headers
      .get("set-cookie")
      ?.split(";")[0]
    expect(
      (
        await fixture.request(
          "/api/manage/platform",
          "GET",
          undefined,
          cookie,
        )
      ).status,
    ).toBe(200)
  })
  test("keeps management private while public views need no API token", async () => {
    const fixture = await createFixture()
    expect(
      (await fixture.request("/api/manage/platform"))
        .status,
    ).toBe(401)
    expect(
      (await fixture.request("/api/display/view/workbench"))
        .status,
    ).toBe(200)
    const state = await (
      await fixture.request(
        "/api/manage/platform",
        "GET",
        undefined,
        fixture.cookie,
      )
    ).json()
    expect(state).not.toHaveProperty("setupToken")
    expect(state).not.toHaveProperty("sessions")
    expect(state).not.toHaveProperty("pinHashes")
  })
  test("one management sign-in enables public printer controls across views and sign-out revokes them", async () => {
    const fixture = await createFixture()
    await fixture.request(
      "/api/manage/platform/views/workbench",
      "PUT",
      { ...fixture.view, isControlEnabled: true },
      fixture.cookie,
    )
    await fixture.save("views", {
      ...fixture.view,
      id: "camera",
      isControlEnabled: true,
    })
    fixture.platform.hub.publish({
      channelId: "printers/workbench",
      data: {
        printers: [
          {
            id: "printer-a",
            name: "Printer",
            jobName: "Bracket",
            percent: 20,
            state: "printing",
          },
        ],
      },
    })
    const execute = vi
      .spyOn(fixture.platform.runtime, "executeAction")
      .mockResolvedValue({ ok: true })
    const action = {
      panelId: "printers",
      action: "pause",
      payload: { printerId: "printer-a" },
    }
    const publicSnapshot = await (
      await fixture.request("/api/display/view/workbench")
    ).json()
    expect(publicSnapshot.isAuthenticated).toBe(false)
    expect(publicSnapshot.canControl).toBe(false)
    expect(
      (
        await fixture.request(
          "/api/display/view/workbench/actions",
          "POST",
          action,
        )
      ).status,
    ).toBe(403)
    expect(execute).not.toHaveBeenCalled()
    const login = await fixture.request(
      "/api/access/login",
      "POST",
      { pin: "123456" },
    )
    const cookie = login.headers
      .get("set-cookie")
      ?.split(";")[0]
    await Promise.all(
      ["workbench", "camera"].map(async (id) => {
        const snapshot = await (
          await fixture.request(
            `/api/display/view/${id}`,
            "GET",
            undefined,
            cookie,
          )
        ).json()
        expect(snapshot.isAuthenticated).toBe(true)
        expect(snapshot.canControl).toBe(true)
        expect(
          (
            await fixture.request(
              `/api/display/view/${id}/actions`,
              "POST",
              action,
              cookie,
            )
          ).status,
        ).toBe(200)
      }),
    )
    expect(execute).toHaveBeenCalledTimes(2)
    await fixture.request(
      "/api/access/logout",
      "POST",
      {},
      cookie,
    )
    expect(
      (
        await fixture.request(
          "/api/display/view/camera/actions",
          "POST",
          action,
          cookie,
        )
      ).status,
    ).toBe(403)
    expect(
      (
        await fixture.request(
          "/api/display/view/camera",
          "GET",
          undefined,
          cookie,
        )
      ).status,
    ).toBe(200)
    expect(execute).toHaveBeenCalledTimes(2)
  })
  test("view-specific PINs and expired management sessions cannot operate printers", async () => {
    const fixture = await createFixture()
    await fixture.request(
      "/api/manage/platform/views/workbench",
      "PUT",
      {
        ...fixture.view,
        access: "pin",
        pin: "4477",
        isControlEnabled: true,
      },
      fixture.cookie,
    )
    const unlock = await fixture.request(
      "/api/access/unlock",
      "POST",
      { kind: "view", id: "workbench", pin: "4477" },
    )
    const viewerCookie = unlock.headers
      .get("set-cookie")
      ?.split(";")[0]
    const viewer = await (
      await fixture.request(
        "/api/display/view/workbench",
        "GET",
        undefined,
        viewerCookie,
      )
    ).json()
    expect(viewer.isAuthenticated).toBe(false)
    expect(viewer.canControl).toBe(false)
    const management = await fixture.request(
      "/api/access/unlock",
      "POST",
      { kind: "view", id: "workbench", pin: "123456" },
    )
    const managementCookie = management.headers
      .get("set-cookie")
      ?.split(";")[0]
    expect(
      (
        await (
          await fixture.request(
            "/api/access/session",
            "GET",
            undefined,
            managementCookie,
          )
        ).json()
      ).isAuthenticated,
    ).toBe(true)
    await fixture.request(
      "/api/manage/platform/views/workbench",
      "PUT",
      { ...fixture.view, isControlEnabled: true },
      fixture.cookie,
    )
    fixture.platform.store.update((previous) => ({
      ...previous,
      sessions: previous.sessions.map((session) =>
        session.isAdmin
          ? { ...session, expiresAt: Date.now() - 1 }
          : session,
      ),
    }))
    const expired = await (
      await fixture.request(
        "/api/display/view/workbench",
        "GET",
        undefined,
        managementCookie,
      )
    ).json()
    expect(expired.canControl).toBe(false)
    expect(expired.isAuthenticated).toBe(false)
    expect(
      (
        await fixture.request(
          "/api/display/view/workbench/actions",
          "POST",
          { panelId: "printers", action: "stop" },
          managementCookie,
        )
      ).status,
    ).toBe(403)
  })
  test("requires the one-time setup token and rejects a second setup", async () => {
    const fixture = await createFixture()
    expect(
      (
        await fixture.request("/api/access/setup", "POST", {
          setupToken: "incorrect",
          pin: "1234",
        })
      ).status,
    ).toBe(403)
    expect(
      (
        await fixture.request("/api/access/login", "POST", {
          pin: "wrong",
        })
      ).status,
    ).toBe(401)
    expect(
      (
        await fixture.request("/api/access/login", "POST", {
          pin: "123456",
        })
      ).status,
    ).toBe(200)
    expect(
      readFileSync(fixture.file, "utf8"),
    ).not.toContain('"123456"')
  })
  test("a screen's snapshot answers activity per view and per panel", async () => {
    const fixture = await createFixture()
    await fixture.save("channels", {
      id: "rip-deck/live",
      name: "Rip deck",
      sourceId: "events",
      type: "rip-deck.v1",
      settings: {},
    })
    await fixture.save("views", {
      ...fixture.view,
      id: "now",
      name: "Now",
      layout: "split",
      isActiveOnly: true,
      panels: [
        ...fixture.view.panels,
        {
          id: "rips",
          specId: "rip-deck",
          bindings: { data: "rip-deck/live" },
          settings: {},
        },
      ],
    })
    expect(
      (
        await fixture.save("screens", {
          id: "working",
          name: "Working",
          defaultViewId: "now",
          viewIds: ["now", "workbench"],
          access: "public",
        })
      ).status,
    ).toBe(201)
    fixture.platform.hub.publish({
      channelId: "printers/workbench",
      data: { printers: [] },
    })
    fixture.platform.hub.publish({
      channelId: "rip-deck/live",
      data: {
        bays: [],
        alerts: [],
        isPresent: true,
        activeCount: 1,
        loadedDiscCount: 1,
      },
    })
    const idle = await (
      await fixture.request("/api/display/screen/working")
    ).json()
    expect(idle.view.isActiveOnly).toBe(true)
    expect(idle.panelActivity).toEqual({
      printers: false,
      rips: true,
    })
    expect(idle.availableViews).toEqual([
      { id: "now", name: "Now", isActive: true },
      {
        id: "workbench",
        name: "Workbench",
        isActive: false,
      },
    ])
    fixture.platform.hub.publish({
      channelId: "printers/workbench",
      data: {
        printers: [
          {
            id: "one",
            name: "Printer One",
            jobName: "Desk stand",
            percent: 40,
            state: "printing",
          },
        ],
      },
    })
    const printing = await (
      await fixture.request("/api/display/screen/working")
    ).json()
    expect(printing.panelActivity).toEqual({
      printers: true,
      rips: true,
    })
    expect(printing.availableViews[1].isActive).toBe(true)
  })
  test("a paused track keeps its panel in an active-only view for ten minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    try {
      const fixture = await createFixture()
      await fixture.save("channels", {
        id: "music/now-playing",
        name: "Music",
        sourceId: "events",
        type: "now-playing.v1",
        settings: {},
      })
      await fixture.save("views", {
        ...fixture.view,
        id: "now",
        name: "Now",
        layout: "split",
        isActiveOnly: true,
        panels: [
          ...fixture.view.panels,
          {
            id: "music",
            specId: "now-playing",
            bindings: { data: "music/now-playing" },
            settings: {},
          },
        ],
      })
      fixture.platform.hub.publish({
        channelId: "printers/workbench",
        data: { printers: [] },
      })
      const track = {
        title: "Track One",
        artist: "Artist One",
      }
      const musicActivity = async () =>
        (
          await (
            await fixture.request("/api/display/view/now")
          ).json()
        ).panelActivity.music
      fixture.platform.hub.publish({
        channelId: "music/now-playing",
        data: { ...track, isPlaying: true },
      })
      expect(await musicActivity()).toBe(true)
      vi.advanceTimersByTime(5 * 60 * 1000)
      // Music Assistant turns a sync-group pause into a stop: the payload
      // only says the track is not playing.
      fixture.platform.hub.publish({
        channelId: "music/now-playing",
        data: { ...track, isPlaying: false },
      })
      expect(await musicActivity()).toBe(true)
      vi.advanceTimersByTime(9 * 60 * 1000)
      expect(await musicActivity()).toBe(true)
      vi.advanceTimersByTime(60 * 1000)
      expect(await musicActivity()).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
  test("persists definitions and a kiosk grant without storing the PIN", async () => {
    const fixture = await createFixture()
    expect(
      (
        await fixture.save("views", {
          ...fixture.view,
          id: "private",
          access: "pin",
          pin: "9832",
        })
      ).status,
    ).toBe(201)
    expect(
      (await fixture.request("/api/display/view/private"))
        .status,
    ).toBe(401)
    const unlocked = await fixture.request(
      "/api/access/unlock",
      "POST",
      { kind: "view", id: "private", pin: "9832" },
    )
    const cookie = unlocked.headers
      .get("set-cookie")
      ?.split(";")[0]
    expect(
      (
        await fixture.request(
          "/api/display/view/private",
          "GET",
          undefined,
          cookie,
        )
      ).status,
    ).toBe(200)
    const restored = createPlatformStore({
      file: fixture.file,
    })
    expect(restored.get().views).toHaveLength(2)
    expect(restored.get().sessions.length).toBe(2)
    expect(
      readFileSync(fixture.file, "utf8"),
    ).not.toContain('"9832"')
    await fixture.request(
      "/api/access/lock",
      "POST",
      { kind: "view", id: "private" },
      cookie,
    )
    expect(
      (
        await fixture.request(
          "/api/display/view/private",
          "GET",
          undefined,
          cookie,
        )
      ).status,
    ).toBe(401)
  })
  test("layout edits preserve an existing private view's management-PIN fallback without allowing new private targets to omit a PIN", async () => {
    const fixture = await createFixture()
    expect(
      (
        await fixture.save("views", {
          ...fixture.view,
          id: "new-private",
          access: "pin",
        })
      ).status,
    ).toBe(400)
    expect(
      (
        await fixture.request(
          "/api/manage/platform/views/workbench",
          "PUT",
          { ...fixture.view, access: "pin" },
          fixture.cookie,
        )
      ).status,
    ).toBe(400)
    fixture.platform.store.update((previous) => ({
      ...previous,
      views: previous.views.map((view) => ({
        ...view,
        access: "pin",
      })),
    }))
    const protectedView =
      fixture.platform.store.get().views[0]
    const updated = {
      ...protectedView,
      panels: protectedView.panels.map((panel) => ({
        ...panel,
        settings: {
          ...panel.settings,
          homeGroup: "studio",
        },
      })),
    }
    expect(
      (
        await fixture.request(
          "/api/manage/platform/views/workbench",
          "PUT",
          updated,
        )
      ).status,
    ).toBe(401)
    expect(
      (
        await fixture.request(
          "/api/manage/platform/views/workbench",
          "PUT",
          updated,
          fixture.cookie,
        )
      ).status,
    ).toBe(200)
    expect(
      fixture.platform.store.get().views[0].access,
    ).toBe("pin")
    expect(
      fixture.platform.store.get().views[0].panels[0]
        .settings.homeGroup,
    ).toBe("studio")
    expect(fixture.platform.store.get().pinHashes).toEqual(
      {},
    )
    expect(
      (await fixture.request("/api/display/view/workbench"))
        .status,
    ).toBe(401)
    expect(
      (
        await fixture.request(
          "/api/access/unlock",
          "POST",
          { kind: "view", id: "workbench", pin: "0000" },
        )
      ).status,
    ).toBe(401)
    expect(
      (
        await fixture.request(
          "/api/access/unlock",
          "POST",
          { kind: "view", id: "workbench", pin: "123456" },
        )
      ).status,
    ).toBe(200)
  })

  test("the management PIN unlocks a private display, including one with no PIN of its own", async () => {
    const fixture = await createFixture()
    expect(
      (
        await fixture.save("views", {
          ...fixture.view,
          id: "keyed",
          access: "pin",
          pin: "4477",
        })
      ).status,
    ).toBe(201)
    const wrong = await fixture.request(
      "/api/access/unlock",
      "POST",
      { kind: "view", id: "keyed", pin: "0000" },
    )
    expect(wrong.status).toBe(401)
    const byMaster = await fixture.request(
      "/api/access/unlock",
      "POST",
      { kind: "view", id: "keyed", pin: "123456" },
    )
    expect(byMaster.status).toBe(200)
    fixture.platform.store.update((previous) => ({
      ...previous,
      views: [
        ...previous.views,
        ...previous.views
          .filter((view) => view.id === "keyed")
          .map((view) => ({ ...view, id: "orphan" })),
      ],
    }))
    const orphan = await fixture.request(
      "/api/access/unlock",
      "POST",
      { kind: "view", id: "orphan", pin: "123456" },
    )
    expect(orphan.status).toBe(200)
  })

  test("rejects incompatible bindings and changes which would break an existing view", async () => {
    const fixture = await createFixture()
    const invalid = {
      ...fixture.view,
      id: "invalid",
      panels: [
        { ...fixture.view.panels[0], specId: "weather" },
      ],
    }
    expect(
      (await fixture.save("views", invalid)).status,
    ).toBe(400)
    expect(
      (
        await fixture.request(
          "/api/manage/platform/channels/printers%2Fworkbench",
          "PUT",
          {
            id: "printers/workbench",
            name: "Changed",
            sourceId: "events",
            type: "weather.v1",
            settings: {},
          },
          fixture.cookie,
        )
      ).status,
    ).toBe(400)
    expect(
      (
        await fixture.request(
          "/api/manage/platform/channels/printers%2Fworkbench",
          "DELETE",
          undefined,
          fixture.cookie,
        )
      ).status,
    ).toBe(409)
  })
  test("edits and deletes a channel whose id holds a slash, written as a slash or as %2F", async () => {
    const fixture = await createFixture()
    const channel = fixture.platform.store
      .get()
      .channels.find(
        (item) => item.id === "printers/workbench",
      )
    expect(channel).toBeDefined()
    const written = await fixture.request(
      "/api/manage/platform/channels/printers/workbench",
      "PUT",
      { ...channel, name: "Written slash" },
      fixture.cookie,
    )
    expect(written.status).toBe(200)
    expect(
      fixture.platform.store
        .get()
        .channels.find(
          (item) => item.id === "printers/workbench",
        )?.name,
    ).toBe("Written slash")
    const encoded = await fixture.request(
      "/api/manage/platform/channels/printers%2Fworkbench",
      "PUT",
      { ...channel, name: "Encoded slash" },
      fixture.cookie,
    )
    expect(encoded.status).toBe(200)
    expect(
      fixture.platform.store
        .get()
        .channels.find(
          (item) => item.id === "printers/workbench",
        )?.name,
    ).toBe("Encoded slash")
    expect(
      (
        await fixture.request(
          "/api/manage/platform/channels/printers/other",
          "PUT",
          channel,
          fixture.cookie,
        )
      ).status,
    ).toBe(400)
    expect(
      (
        await fixture.request(
          "/api/manage/platform/channels/printers/workbench",
          "DELETE",
          undefined,
          fixture.cookie,
        )
      ).status,
    ).toBe(409)
    expect(
      (
        await fixture.request(
          "/api/manage/platform/channels/printers/workbench",
          "PUT",
          { ...channel, name: "No session" },
        )
      ).status,
    ).toBe(401)
    for (const [id, path] of [
      ["printers/spare-written", "printers/spare-written"],
      [
        "printers/spare-encoded",
        "printers%2Fspare-encoded",
      ],
    ]) {
      expect(
        (await fixture.save("channels", { ...channel, id }))
          .status,
      ).toBe(201)
      expect(
        (
          await fixture.request(
            `/api/manage/platform/channels/${path}`,
            "DELETE",
            undefined,
            fixture.cookie,
          )
        ).status,
      ).toBe(200)
      expect(
        fixture.platform.store
          .get()
          .channels.some((item) => item.id === id),
      ).toBe(false)
    }
  })
  test("does not expose a private view through a public screen", async () => {
    const fixture = await createFixture()
    await fixture.save("views", {
      ...fixture.view,
      id: "private",
      access: "pin",
      pin: "9832",
    })
    expect(
      (
        await fixture.save("screens", {
          id: "office",
          name: "Office",
          defaultViewId: "private",
          viewIds: ["private"],
          access: "public",
        })
      ).status,
    ).toBe(400)
    expect(
      (
        await fixture.save("screens", {
          id: "office",
          name: "Office",
          defaultViewId: "private",
          viewIds: ["private"],
          access: "pin",
          pin: "4567",
        })
      ).status,
    ).toBe(201)
    const unlocked = await fixture.request(
      "/api/access/unlock",
      "POST",
      { kind: "screen", id: "office", pin: "4567" },
    )
    const cookie = unlocked.headers
      .get("set-cookie")
      ?.split(";")[0]
    expect(
      (
        await fixture.request(
          "/api/display/screen/office",
          "GET",
          undefined,
          cookie,
        )
      ).status,
    ).toBe(200)
    expect(
      (
        await fixture.request(
          "/api/display/view/private",
          "GET",
          undefined,
          cookie,
        )
      ).status,
    ).toBe(401)
  })
  test("scopes controls and media to the current authorized composition", async () => {
    const fixture = await createFixture()
    expect(
      (
        await fixture.request(
          "/api/display/view/workbench/actions",
          "POST",
          { panelId: "printers", action: "stop" },
        )
      ).status,
    ).toBe(403)
    expect(
      (
        await fixture.request(
          "/api/display/view/workbench/media/other/asset",
        )
      ).status,
    ).toBe(403)
    const media = vi
      .spyOn(fixture.platform.runtime, "getMedia")
      .mockResolvedValue(
        new Response("<script>bad</script>", {
          headers: { "content-type": "text/html" },
        }),
      )
    expect(
      (
        await fixture.request(
          "/api/display/view/workbench/media/printers%2Fworkbench/asset",
        )
      ).status,
    ).toBe(415)
    expect(media).toHaveBeenCalledOnce()
    media.mockResolvedValue(
      new Response("<svg/>", {
        headers: { "content-type": "image/svg+xml" },
      }),
    )
    const svg = await fixture.request(
      "/api/display/view/workbench/media/printers%2Fworkbench/asset",
    )
    expect(svg.status).toBe(200)
    expect(svg.headers.get("content-security-policy")).toBe(
      "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    )
  })
  test("every page polling one camera still shares a single source request", async () => {
    const fixture = await createFixture()
    const media = vi
      .spyOn(fixture.platform.runtime, "getMedia")
      .mockImplementation(
        async () =>
          new Response(Uint8Array.of(0xff, 0xd8, 0xff), {
            headers: { "content-type": "image/jpeg" },
          }),
      )
    // Two displays, a page's cache-busting `frame`, and the management route
    // all read the same camera.
    const responses = await Promise.all([
      fixture.request(
        "/api/display/view/workbench/media/printers%2Fworkbench/asset?kind=camera",
      ),
      fixture.request(
        "/api/display/view/workbench/media/printers%2Fworkbench/asset?kind=camera&frame=7",
      ),
      fixture.request(
        "/api/platform/channels/printers%2Fworkbench/media/asset?kind=camera",
        "GET",
        undefined,
        fixture.cookie,
      ),
    ])
    expect(
      responses.map((response) => response.status),
    ).toEqual([200, 200, 200])
    expect(
      responses.map((response) =>
        response.headers.get("cache-control"),
      ),
    ).toEqual([
      "private, no-store",
      "private, no-store",
      "private, no-store",
    ])
    expect(media).toHaveBeenCalledOnce()
    expect(media.mock.calls[0]?.[0]).toEqual({
      channelId: "printers/workbench",
      assetId: "asset",
      kind: "camera",
      query: { kind: "camera" },
    })
    await fixture.request(
      "/api/display/view/workbench/media/printers%2Fworkbench/asset",
    )
    expect(media).toHaveBeenCalledTimes(2)
    // A warm still never answers a page that may not see the view.
    await fixture.request(
      "/api/manage/platform/views/workbench",
      "PUT",
      { ...fixture.view, access: "pin", pin: "4477" },
      fixture.cookie,
    )
    expect(
      (
        await fixture.request(
          "/api/display/view/workbench/media/printers%2Fworkbench/asset?kind=camera",
        )
      ).status,
    ).toBe(401)
    expect(media).toHaveBeenCalledTimes(2)
  })
  test("a camera still that is a stream or a video is refused with 415", async () => {
    const fixture = await createFixture()
    const media = vi.spyOn(
      fixture.platform.runtime,
      "getMedia",
    )
    const statuses = await [
      "multipart/x-mixed-replace; boundary=frame",
      "video/mp4",
      "text/html",
    ].reduce(
      async (previous, contentType) => {
        const collected = await previous
        media.mockResolvedValueOnce(
          new Response("not a picture", {
            headers: { "content-type": contentType },
          }),
        )
        const response = await fixture.request(
          "/api/display/view/workbench/media/printers%2Fworkbench/asset?kind=camera",
        )
        return collected.concat([response.status])
      },
      Promise.resolve([] as readonly number[]),
    )
    expect(statuses).toEqual([415, 415, 415])
    expect(media).toHaveBeenCalledTimes(3)
  })
  test("keeps source secrets out of management and viewer responses", async () => {
    const fixture = await createFixture()
    await fixture.save("sources", {
      id: "photos",
      name: "Photos",
      adapter: "immich",
      settings: { url: "https://photos.example.test" },
      secrets: { apiKey: "private-key" },
      isEnabled: false,
    })
    const response = await fixture.request(
      "/api/manage/platform",
      "GET",
      undefined,
      fixture.cookie,
    )
    expect(await response.text()).not.toContain(
      "private-key",
    )
    expect(
      fixture.platform.store.get().secrets.photos?.apiKey,
    ).toBe("private-key")
  })
  test("rejects cross-origin mutations and rate limits PIN attempts", async () => {
    const fixture = await createFixture()
    const response = await fixture.app.request(
      "/api/access/logout",
      {
        method: "POST",
        headers: {
          Origin: "https://attacker.invalid",
          Cookie: fixture.cookie,
        },
      },
    )
    expect(response.status).toBe(403)
    await Promise.all(
      Array.from({ length: 5 }, () =>
        fixture.request("/api/access/login", "POST", {
          pin: "wrong",
        }),
      ),
    )
    expect(
      (
        await fixture.request("/api/access/login", "POST", {
          pin: "wrong",
        })
      ).status,
    ).toBe(429)
  })
  test("only a rejected PIN counts toward the one-minute limit", async () => {
    const fixture = await createFixture()
    const signIns = await Promise.all(
      Array.from({ length: 6 }, () =>
        fixture.request("/api/access/login", "POST", {
          pin: "123456",
        }),
      ),
    )
    expect(signIns.map(({ status }) => status)).toEqual([
      200, 200, 200, 200, 200, 200,
    ])
    await Promise.all(
      Array.from({ length: 5 }, () =>
        fixture.request("/api/access/login", "POST", {
          pin: "wrong",
        }),
      ),
    )
    expect(
      (
        await fixture.request("/api/access/login", "POST", {
          pin: "123456",
        })
      ).status,
    ).toBe(429)
  })
  test("unlocking a display counts only rejected PINs, for the display and for management", async () => {
    const fixture = await createFixture()
    await fixture.save("views", {
      ...fixture.view,
      id: "keyed",
      access: "pin",
      pin: "4477",
    })
    const unlock = (pin: string) =>
      fixture.request("/api/access/unlock", "POST", {
        kind: "view",
        id: "keyed",
        pin,
      })
    const unlocks = await Promise.all(
      [
        "4477",
        "123456",
        "4477",
        "123456",
        "4477",
        "123456",
      ].map(unlock),
    )
    expect(unlocks.map(({ status }) => status)).toEqual([
      200, 200, 200, 200, 200, 200,
    ])
    const rejected = await Promise.all(
      Array.from({ length: 5 }, () => unlock("0000")),
    )
    expect(rejected.map(({ status }) => status)).toEqual([
      401, 401, 401, 401, 401,
    ])
    expect((await unlock("4477")).status).toBe(429)
    expect(
      (
        await fixture.request("/api/access/login", "POST", {
          pin: "123456",
        })
      ).status,
    ).toBe(429)
  })
  test("disabled component plugins hide dependent presets and cannot be used", async () => {
    const fixture = await createFixture()
    const response = await fixture.request(
      "/api/manage/platform/plugins/castkit.views.photos",
      "PUT",
      { isEnabled: false },
      fixture.cookie,
    )
    expect(response.status).toBe(200)
    const catalog = await (
      await fixture.request(
        "/api/manage/platform",
        "GET",
        undefined,
        fixture.cookie,
      )
    ).json()
    expect(
      catalog.presets.some(
        (preset: { id: string }) =>
          preset.id === "agenda-photos",
      ),
    ).toBe(false)
    expect(
      catalog.viewSpecs.some(
        (spec: { id: string }) => spec.id === "photo-frame",
      ),
    ).toBe(false)
    const inUse = await fixture.request(
      "/api/manage/platform/plugins/castkit.views.printers",
      "PUT",
      { isEnabled: false },
      fixture.cookie,
    )
    expect(inUse.status).toBe(409)
  })
  test("deleting an assigned view names its screens and succeeds after removing its assignments", async () => {
    const fixture = await createFixture()
    await fixture.save("screens", {
      id: "desktop",
      name: "Desktop",
      defaultViewId: "workbench",
      viewIds: ["workbench"],
      access: "public",
    })
    const blocked = await fixture.request(
      "/api/manage/platform/views/workbench",
      "DELETE",
      undefined,
      fixture.cookie,
    )
    expect(blocked.status).toBe(409)
    expect(await blocked.json()).toEqual({
      error:
        "Remove this view from these screens before deleting it: Desktop.",
    })
    expect(
      fixture.platform.store
        .get()
        .views.some((view) => view.id === "workbench"),
    ).toBe(true)
    expect(
      (
        await fixture.request(
          "/api/manage/platform/screens/desktop",
          "DELETE",
          undefined,
          fixture.cookie,
        )
      ).status,
    ).toBe(200)
    expect(
      (
        await fixture.request(
          "/api/manage/platform/views/workbench",
          "DELETE",
          undefined,
          fixture.cookie,
        )
      ).status,
    ).toBe(200)
    expect(
      fixture.platform.store
        .get()
        .views.some((view) => view.id === "workbench"),
    ).toBe(false)
    expect(
      createPlatformStore({ file: fixture.file })
        .get()
        .views.some((view) => view.id === "workbench"),
    ).toBe(false)
  })
  test("editing a screen preserves its persistent selection", async () => {
    const fixture = await createFixture()
    await fixture.save("views", {
      ...fixture.view,
      id: "second",
    })
    const screen = {
      id: "desktop",
      name: "Desktop",
      defaultViewId: "workbench",
      viewIds: ["workbench", "second"],
      access: "public",
    }
    await fixture.save("screens", screen)
    fixture.platform.screens.select({
      screenId: "desktop",
      viewId: "second",
    })
    const response = await fixture.request(
      "/api/manage/platform/screens/desktop",
      "PUT",
      { ...screen, name: "Updated" },
      fixture.cookie,
    )
    expect(response.status).toBe(200)
    expect(
      fixture.platform.getTarget({
        kind: "screen",
        id: "desktop",
      })?.view.id,
    ).toBe("second")
  })
  test("restores the base view after a temporary high-priority selection expires", async () => {
    const fixture = await createFixture()
    await fixture.save("views", {
      ...fixture.view,
      id: "alert",
    })
    await fixture.save("screens", {
      id: "desktop",
      name: "Desktop",
      defaultViewId: "workbench",
      viewIds: ["workbench", "alert"],
      access: "public",
    })
    fixture.platform.screens.select({
      screenId: "desktop",
      viewId: "alert",
      durationSeconds: 0.05,
      priority: 100,
    })
    expect(
      fixture.platform.getTarget({
        kind: "screen",
        id: "desktop",
      })?.view.id,
    ).toBe("alert")
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(
      fixture.platform.getTarget({
        kind: "screen",
        id: "desktop",
      })?.view.id,
    ).toBe("workbench")
  })
})

test("tags survive management saves and a store reload for every collection", async () => {
  const fixture = await createFixture()
  const definitions = {
    sources: {
      id: "tagged-source",
      name: "Tagged source",
      adapter: "mqtt",
      settings: {},
      isEnabled: true,
      tags: ["Controls", "Shared"],
    },
    channels: {
      id: "tagged-channel",
      name: "Tagged channel",
      sourceId: "tagged-source",
      type: "entities.v1",
      settings: {},
      tags: ["Controls"],
    },
    views: {
      ...fixture.view,
      id: "tagged-view",
      tags: ["Information"],
    },
    screens: {
      id: "tagged-screen",
      name: "Tagged screen",
      defaultViewId: "tagged-view",
      viewIds: ["tagged-view"],
      access: "public",
      tags: ["Browser"],
    },
  }
  for (const [collection, definition] of Object.entries(
    definitions,
  )) {
    expect(
      (await fixture.save(collection, definition)).status,
    ).toBe(201)
  }
  const reloaded = createPlatformStore({
    file: fixture.file,
  }).get()
  for (const [collection, definition] of Object.entries(
    definitions,
  )) {
    expect(
      reloaded[collection as keyof typeof definitions].find(
        (item) => item.id === definition.id,
      )?.tags,
    ).toEqual(definition.tags)
  }
  expect(
    (
      await fixture.save("views", {
        ...fixture.view,
        id: "invalid-tags",
        tags: [""],
      })
    ).status,
  ).toBe(400)
})

test("dismissing a server issue is kept by CastKit and never reaches the source", async () => {
  const fixture = await createFixture()
  await fixture.save("channels", {
    id: "servers/live",
    name: "Servers",
    sourceId: "events",
    type: "servers.v1",
    settings: {},
  })
  await fixture.save("views", {
    ...fixture.view,
    id: "desk",
    name: "Desk",
    isControlEnabled: true,
    panels: [
      {
        id: "alerts",
        specId: "servers",
        bindings: { data: "servers/live" },
        settings: { presentation: "alerts" },
      },
    ],
  })
  fixture.platform.hub.publish({
    channelId: "servers/live",
    data: {
      hosts: [
        {
          id: "nas",
          name: "NAS",
          group: "Servers",
          pools: [{ name: "media", usedPercent: 96 }],
        },
      ],
    },
  })
  // CastKit publishes its own state while it starts.
  fixture.publisher.publish.mockClear()
  const act = (key: unknown, cookie = fixture.cookie) =>
    fixture.request(
      "/api/display/view/desk/actions",
      "POST",
      {
        panelId: "alerts",
        action: "acknowledge_server_issue",
        payload: { key },
      },
      cookie,
    )
  expect((await act("nas:pool:other")).status).toBe(409)
  expect((await act(12)).status).toBe(409)
  expect((await act("nas:pool:media")).status).toBe(200)
  expect(fixture.publisher.publish).not.toHaveBeenCalled()
  const shown = await (
    await fixture.request(
      "/api/display/view/desk",
      "GET",
      undefined,
      fixture.cookie,
    )
  ).json()
  expect(
    shown.view.panels[0].settings.acknowledgedServerIssues,
  ).toEqual({ "nas:pool:media": 96 })
  // What a person saved for the view itself stays as it was.
  expect(
    fixture.platform.store
      .get()
      .views.find(({ id }) => id === "desk")?.panels[0]
      ?.settings,
  ).toEqual({ presentation: "alerts" })
})
