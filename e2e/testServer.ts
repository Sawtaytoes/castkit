import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createChromiumEngine } from "@castkit/render/chromiumEngine"
import type {
  CommandHandler,
  MqttPublisher,
} from "@castkit/shared/mqtt/publisher"
import { serve } from "@hono/node-server"
import { createApp } from "../packages/server/src/app.ts"
import { createBrowserMode } from "../packages/server/src/browser/browserMode.ts"
import { startStreamFrameService } from "../packages/server/src/browser/streamFrameService.ts"
import { loadConfig } from "../packages/server/src/config/env.ts"
import { watchDeviceTargets } from "../packages/server/src/platform/deviceTargetWatcher.ts"
import { createPlatform } from "../packages/server/src/platform/platform.ts"
import { attachPlatformSockets } from "../packages/server/src/platform/platformSockets.ts"
import { hashPin } from "../packages/server/src/platform/platformStore.ts"
import { createPluginPackageManager } from "../packages/server/src/platform/plugins/pluginPackages.ts"
import { createIdleClosingBrowser } from "../packages/server/src/render/idleClosingBrowser.ts"
import { applyDeviceDefinitions } from "../packages/server/src/state/applyDeviceDefinitions.ts"
import { createDeviceDefinitionStore } from "../packages/server/src/state/deviceDefinitionStore.ts"
import { createDeviceStore } from "../packages/server/src/state/deviceStore.ts"
import { createRenderTokenStore } from "../packages/server/src/state/renderTokenStore.ts"

/**
 * Boots the REAL CastKit server — real page shell, real `/d/<id>/ws` hub, real
 * command→MQTT bridge — with the broker swapped for a recording stub.
 *
 * The component suite mocks the socket to test the client in isolation; this
 * layer exists to cover what that necessarily stubs out: the server's snapshot
 * assembly, the WebSocket upgrade, and the device→MQTT command path.
 *
 * Two control routes let a spec play the part of Home Assistant. They live
 * here, in the e2e harness, and never ship in the server.
 */

export const E2E_DEVICE_ID = "e2e-square"

/** A 480x480 touch panel like the image-stream Prestos, for frames drawn ahead. */
export const E2E_STREAM_DEVICE_ID = "e2e-stream"

/** Pinned rather than left to the env default, so the specs read literally. */
export const E2E_BASE_TOPIC = "castkit"

export const e2eTopics = {
  nowPlaying: `${E2E_BASE_TOPIC}/${E2E_DEVICE_ID}/now_playing/set`,
  queue: `${E2E_BASE_TOPIC}/${E2E_DEVICE_ID}/queue/set`,
  view: `${E2E_BASE_TOPIC}/${E2E_DEVICE_ID}/view/set`,
  command: `${E2E_BASE_TOPIC}/${E2E_DEVICE_ID}/command`,
}

/** Captures publishes and exposes the server's own subscribe handlers. */
const createRecordingPublisher = () => {
  const published: {
    topic: string
    payload: string
  }[] = []
  const handlers: CommandHandler[] = []

  const publisher: MqttPublisher = {
    isEnabled: true,
    isConnected: true,
    whenConnected: async () => {},
    whenSettled: async () => {},
    publish: async ({ topic, payload }) => {
      published.push({
        topic,
        payload:
          typeof payload === "string"
            ? payload
            : Buffer.from(payload).toString("base64"),
      })
    },
    subscribe: async ({ handler }) => {
      handlers.push(handler)
    },
    close: async () => {},
  }

  return { publisher, published, handlers }
}

export const startTestServer = async ({
  port,
  mealieRecipes = [
    {
      name: "Lemon chickpea skillet",
      slug: "lemon-chickpea-skillet",
      recipeYield: "4 servings",
      recipeIngredient: [
        { display: "2 cans chickpeas, drained" },
        { display: "1 lemon" },
        { display: "2 tablespoons olive oil" },
        { display: "Salt, to taste" },
      ],
      recipeInstructions: [
        {
          text: "Warm the olive oil in a skillet. Add the drained chickpeas and stir gently until warmed through.",
        },
        {
          text: "Stir in the lemon juice. Season to taste and serve warm.",
        },
      ],
    },
  ],
}: {
  port: number
  mealieRecipes?: {
    name: string
    slug: string
    [key: string]: unknown
  }[]
}) => {
  const configDir = mkdtempSync(
    join(tmpdir(), "castkit-e2e-"),
  )
  const devicesFile = join(configDir, "devices.json")
  writeFileSync(
    devicesFile,
    JSON.stringify([
      {
        id: "e2e-eink",
        label: "Recipe ePaper display",
        mac: "02:00:00:00:00:09",
        width: 800,
        height: 480,
        colorMode: "spectra6",
        rotation: 0,
        repaint: "super-slow",
        power: "wired",
      },
      {
        renderer: "browser",
        id: E2E_DEVICE_ID,
        label: "E2E Square",
        mac: "aa:bb:cc:dd:ee:ff",
        width: 720,
        height: 720,
        shape: "square",
        hasTouch: true,
        hasViewDrawer: true,
        color: "full",
        externalViews: [
          {
            name: "Disc App",
            url: `http://localhost:${port}/__test__/external`,
          },
        ],
      },
      {
        renderer: "browser",
        id: E2E_STREAM_DEVICE_ID,
        label: "Stream test display",
        mac: "02:00:00:00:00:04",
        width: 480,
        height: 480,
        shape: "square",
        hasTouch: true,
        color: "full",
        views: [
          "Now Playing",
          "Queue",
          "Calendar",
          "Ambient",
        ],
      },
      {
        renderer: "browser",
        id: "e2e-preview",
        label: "Preview test display",
        mac: "02:00:00:00:00:03",
        width: 720,
        height: 720,
        shape: "square",
        hasTouch: true,
        color: "full",
      },
      {
        renderer: "browser",
        id: "e2e-game",
        label: "Game test display",
        mac: "02:00:00:00:00:05",
        width: 720,
        height: 720,
        shape: "square",
        hasTouch: true,
        color: "full",
      },
    ]),
  )

  const config = loadConfig({
    PORT: String(port),
    INKCAST_DEVICES_FILE: devicesFile,
    CASTKIT_PUBLIC_URL: `http://localhost:${port}`,
    MQTT_BASE_TOPIC: E2E_BASE_TOPIC,
  })

  const { publisher, published, handlers } =
    createRecordingPublisher()
  const platform = await createPlatform({
    // Specs install runtime plugin packages into this server's own directory.
    pluginManager: createPluginPackageManager({
      directory: mkdtempSync(
        join(tmpdir(), "castkit-e2e-plugins-"),
      ),
    }),
    publisher,
    devices: config.devices,
    browserDevices: config.browserDevices,
    publicUrl: config.publicUrl,
  })
  const browserMode = createBrowserMode({
    config,
    publisher,
    platform,
    getGlobalClockConfig: () => ({
      isTwelveHour: true,
      isNumericDate: false,
    }),
  })
  await browserMode.start()
  platform.setDeviceNavigationReader(
    browserMode.readSelectedExternalView,
  )
  platform.setDeviceCaptureReader(
    browserMode.readCaptureTarget,
  )
  platform.store.update((previous) => ({
    ...previous,
    adminHash: hashPin("2468"),
    sources: [
      {
        id: "chooser-events",
        name: "Queue chooser events",
        adapter: "mqtt",
        settings: { mediaUrl: `http://localhost:${port}` },
        isEnabled: true,
      },
      {
        id: "events",
        name: "Events",
        adapter: "mqtt",
        settings: { mediaUrl: "https://media.example" },
        isEnabled: true,
      },
    ],
    channels: [
      {
        id: "timers/fixture",
        name: "Room timers",
        sourceId: "events",
        type: "entities.v1",
        settings: {
          actions: [
            "pause",
            "start",
            "cancel",
            "undo_cancel",
            "add_5_minutes",
          ],
          commandTopic: "fixture/timers/command",
        },
      },
      {
        id: "queues/fixture",
        name: "Queue chooser fixture",
        sourceId: "chooser-events",
        type: "queue-picker.v1",
        settings: {
          actions: [
            "touch",
            "choose",
            "remove",
            "reset",
            "dismiss",
          ],
          commandTopic: "castkit/queues/fixture/command",
        },
      },
      {
        id: "range/fixture",
        name: "Range controls",
        sourceId: "events",
        type: "entities.v1",
        settings: {
          actions: ["turn_on", "turn_off"],
          commandTopic:
            "castkit/channels/range/fixture/command",
        },
      },
      {
        id: "points/task-totals",
        name: "Task total fixture",
        sourceId: "events",
        type: "kids-points.v1",
        settings: {},
      },
      {
        id: "points/fixture",
        name: "Fixture points",
        sourceId: "events",
        type: "kids-points.v1",
        settings: {},
      },
      {
        id: "printers/lab",
        name: "Lab printers",
        sourceId: "events",
        type: "printers.v1",
        settings: {},
      },
    ],
    views: [
      ...["priority", "legacy"].map((presentation) => ({
        id: `timers-${presentation}`,
        name: "Room timers",
        layout: "single" as const,
        theme: "dark" as const,
        access: "public" as const,
        isControlEnabled: true,
        panels: [
          {
            id: "timers",
            specId: "timers",
            bindings: { data: "timers/fixture" },
            settings: {
              presentation,
              room: "lounge",
              isActiveOnly: true,
            },
          },
        ],
      })),
      {
        id: "queue-chooser",
        name: "Queue chooser",
        layout: "single",
        theme: "dark",
        access: "public",
        isControlEnabled: true,
        panels: [
          {
            id: "chooser",
            specId: "queue-picker",
            bindings: { data: "queues/fixture" },
            settings: {},
          },
        ],
      },
      {
        id: "range-controls",
        name: "Range controls",
        layout: "single",
        theme: "dark",
        access: "public",
        isControlEnabled: true,
        panels: [
          {
            id: "light",
            specId: "entities",
            bindings: { data: "range/fixture" },
            settings: {},
          },
        ],
      },
      {
        id: "task-totals",
        name: "Task totals",
        layout: "single",
        theme: "dark",
        access: "public",
        isControlEnabled: true,
        panels: [
          {
            id: "points",
            specId: "kids-points",
            bindings: { data: "points/task-totals" },
            settings: {},
          },
        ],
      },
      {
        id: "scan-monitor",
        name: "Scan monitor",
        layout: "single",
        theme: "dark",
        access: "public",
        isControlEnabled: false,
        isActiveOnly: true,
        panels: [
          {
            id: "points",
            specId: "kids-points",
            bindings: { data: "points/fixture" },
            settings: { scanSeconds: 3 },
          },
        ],
      },
      {
        id: "lab",
        name: "Lab",
        layout: "split",
        theme: "dark",
        access: "public",
        isControlEnabled: true,
        panels: [
          {
            id: "printers",
            specId: "printer-status",
            bindings: { data: "printers/lab" },
            settings: {},
          },
          {
            id: "time",
            specId: "clock",
            bindings: {} as Record<string, string>,
            settings: {},
          },
        ],
      },
      {
        id: "private-lab",
        name: "Private lab",
        layout: "single",
        theme: "dark",
        access: "pin",
        isControlEnabled: true,
        panels: [
          {
            id: "printers",
            specId: "printer-status",
            bindings: { data: "printers/lab" },
            settings: {},
          },
        ],
      },
    ],
    screens: [
      {
        id: "desktop",
        name: "Desktop",
        access: "public",
        defaultViewId: "lab",
        viewIds: ["lab"],
      },
    ],
    pinHashes: { "view:private-lab": hashPin("1357") },
  }))
  // Each independently scheduled browser spec owns its broker channel.
  platform.store.update((previous) => ({
    ...previous,
    channels: previous.channels.concat(
      ["preview", "zoom"].map((kind) => ({
        id: `printers/${kind}`,
        name: `${kind} printers`,
        sourceId: "events",
        type: "printers.v1",
        settings: {},
      })),
    ),
    views: previous.views.concat(
      ["preview", "zoom"].map((kind) => ({
        id: `${kind}-lab`,
        name: `${kind} lab`,
        layout: "single" as const,
        theme: "dark" as const,
        access: "public" as const,
        isControlEnabled: true,
        panels: [
          {
            id: "printers",
            specId: "printer-status",
            bindings: { data: `printers/${kind}` },
            settings: {},
          },
        ],
      })),
    ),
  }))
  platform.store.update((previous) => ({
    ...previous,
    channels: previous.channels.concat([
      {
        id: "usage/fixture",
        name: "Usage fixture",
        sourceId: "events",
        type: "ai-usage.v1",
        settings: {},
      },
    ]),
    views: previous.views.concat([
      {
        id: "usage",
        name: "AI Usage",
        layout: "single",
        theme: "dark",
        access: "public",
        isControlEnabled: false,
        panels: [
          {
            id: "usage",
            specId: "ai-usage",
            bindings: { data: "usage/fixture" },
            settings: {},
          },
        ],
      },
    ]),
  }))
  platform.store.update((previous) => ({
    ...previous,
    views: previous.views.concat([
      {
        id: "usage-combined",
        name: "Usage composition",
        layout: "adaptive",
        theme: "dark",
        access: "public",
        isControlEnabled: false,
        panels: [
          {
            id: "usage",
            specId: "ai-usage",
            bindings: { data: "usage/fixture" },
            settings: {
              isProviderSelectionEnabled: true,
              providerIds: ["claude", "codex"],
              isWindowSelectionEnabled: true,
              windowIds: [
                "claude:weekly",
                "claude:session",
                "codex:weekly",
              ],
              isPositiveUsageOnly: true,
              isAlertReplacementEnabled: true,
              alertPercent: 80,
            },
          },
          {
            id: "clock",
            specId: "clock",
            bindings: {},
            settings: {},
          },
        ],
      },
    ]),
  }))
  platform.store.update((previous) => ({
    ...previous,
    views: previous.views.concat([
      {
        id: "usage-multiple",
        name: "Subscription navigation",
        layout: "adaptive",
        theme: "dark",
        access: "public",
        isControlEnabled: false,
        panels: ["claude", "codex"].map((providerId) => ({
          id: providerId,
          specId: "ai-usage",
          bindings: { data: "usage/fixture" },
          settings: {
            isProviderSelectionEnabled: true,
            providerIds: [providerId],
            isAlertReplacementEnabled: true,
          },
        })),
      },
    ]),
  }))
  platform.store.update((previous) => ({
    ...previous,
    channels: previous.channels.concat([
      {
        id: "game/fixture",
        name: "Game fixture",
        sourceId: "events",
        type: "scoreboard.v1",
        settings: {},
      },
    ]),
    views: previous.views.concat([
      {
        id: "game",
        name: "Game",
        layout: "single",
        theme: "dark",
        access: "public",
        isControlEnabled: false,
        panels: [
          {
            id: "score",
            specId: "scoreboard",
            bindings: { data: "game/fixture" },
            // One display of its own, so no other spec meets the game.
            settings: { automaticDeviceIds: "e2e-game" },
          },
        ],
      },
    ]),
  }))
  await platform.refresh()
  const deviceDefinitionStore = createDeviceDefinitionStore(
    {
      devices: config.devices,
      browserDevices: config.browserDevices,
      devicesFile,
    },
  )
  const app = createApp({
    config,
    platform,
    deviceStore: createDeviceStore({ deviceIds: [] }),
    deviceDefinitionStore,
    getDeviceSettings: browserMode.getDeviceSettings,
    onDeviceDefinitionsChanged: () => {
      const changes = applyDeviceDefinitions({
        config,
        definitions: deviceDefinitionStore.getAll(),
      })
      if (!changes) return true
      platform.refreshDeviceViews()
      changes.forEach((deviceId) => {
        void browserMode.refreshDeviceDefinition(deviceId)
      })
      return false
    },
    setDeviceSetting: browserMode.setDeviceSetting,
    pushController: {
      deviceById: new Map(),
      renderDevice: async () => null,
      getRenderSettings: (deviceId) => {
        const device = config.devices.find(
          (item) => item.id === deviceId,
        )
        return device ? { device } : null
      },
      renderPreview: async () =>
        Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==",
          "base64",
        ),
      pushDevice: async () => false,
      setView: async () => false,
      getPrerenderKey: () => undefined,
      prerenderDevice: async () => false,
    },
    renderTokenStore: createRenderTokenStore(),
  })

  app.get("/__test__/mealie/api/recipes", (context) =>
    context.json({ items: mealieRecipes }),
  )
  app.get(
    "/__test__/mealie/api/recipes/:slug",
    (context) => {
      const recipe = mealieRecipes.find(
        (item) => item.slug === context.req.param("slug"),
      )
      return recipe
        ? context.json(recipe)
        : context.json({ error: "Unknown recipe" }, 404)
    },
  )
  /*
   * A recipe too long for one 800 × 480 screen, so the session pages:
   * Ingredients, then Step 1 of 6 through Step 6 of 6 — seven pages. A
   * recipe that fits gets one complete page instead (#344); the Mealie
   * fixture above is that short case.
   */
  app.post("/__test__/cooking", (context) => {
    for (const session of platform.cooking.list())
      platform.cooking.command(session.id, "done")
    const session = platform.cooking.start({
      sourceId: "recipes",
      deviceId: "e2e-eink",
      width: 800,
      height: 480,
      recipe: {
        slug: "lemon-chickpea-skillet",
        name: "Lemon chickpea skillet",
        url: "https://recipes.example/g/home/r/lemon-chickpea-skillet",
        yieldText: "4 servings",
        ingredients: [
          "2 cans chickpeas, drained",
          "1 lemon, juiced",
          "2 tablespoons olive oil",
          "1 small red onion, finely chopped",
          "2 cloves garlic, minced",
          "1 teaspoon ground cumin",
          "1 cup cherry tomatoes, halved",
          "2 cups baby spinach",
        ],
        instructions: [
          "Warm the olive oil in a large skillet over medium heat. Add the chopped onion and cook, stirring now and then, until it is soft and golden at the edges, about eight minutes.",
          "Add the garlic and cumin. Stir for one more minute until the spices smell toasted, and lower the heat if the garlic starts to brown.",
          "Add the drained chickpeas and the halved tomatoes. Stir gently and cook until the chickpeas are warmed through and the tomatoes begin to soften and release their juice, about six minutes.",
          "Fold in the spinach a handful at a time, waiting for each handful to wilt before adding the next, so the skillet does not cool down or overflow.",
          "Stir in the lemon juice. Season with salt and black pepper to taste, then let the skillet rest off the heat for two minutes.",
          "Spoon the chickpeas into warm bowls and finish each bowl with a drizzle of olive oil.",
        ],
        notes: [],
      },
    })
    return context.json({
      id: session.id,
      key: session.key,
      targetId: platform.cooking.targetId(session),
    })
  })
  // Stand in for Home Assistant publishing to a topic the server subscribed to.
  app.post("/__test__/mqtt", async (context) => {
    const { topic, payload } =
      (await context.req.json()) as {
        topic: string
        payload: unknown
      }
    await Promise.all(
      handlers.map((handler) =>
        handler({
          topic,
          payload:
            typeof payload === "string"
              ? payload
              : JSON.stringify(payload),
        }),
      ),
    )
    return context.json({ ok: true })
  })

  // An upstream image without CORS headers exercises browser color sampling.
  app.get("/__test__/avatar/:person", (context) => {
    const person = context.req.param("person")
    if (!["ada", "grace"].includes(person))
      return context.body(null, 404)
    context.header("Content-Type", "image/jpeg")
    return context.body(
      new Uint8Array(
        readFileSync(
          new URL(
            `./__fixtures__/avatars/${person}.jpg`,
            import.meta.url,
          ),
        ),
      ),
    )
  })
  app.get("/__test__/queue-poster.svg", (context) =>
    context.body(
      '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450" viewBox="0 0 300 450"><rect width="300" height="450" fill="#163b6c"/><circle cx="222" cy="104" r="55" fill="#ffd27a"/><path d="M0 340 105 150 185 285 235 210 300 340V450H0Z" fill="#6cb8a8"/><path d="m0 390 110-160 130 220H0" fill="#285b68"/><text x="24" y="72" fill="white" font-family="sans-serif" font-size="27" font-weight="bold">MOON TRAIL</text></svg>',
      200,
      { "Content-Type": "image/svg+xml" },
    ),
  )
  app.get("/__test__/artwork.svg", (context) =>
    context.body(
      '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#d06020"/></svg>',
      200,
      { "Content-Type": "image/svg+xml" },
    ),
  )
  // The same artwork from a slow upstream: a music server resizing a cover
  // answers in hundreds of milliseconds, every time, and the server proxies
  // each request without a cache of its own.
  app.get("/__test__/slow-artwork.svg", async (context) => {
    const delayMilliseconds = Math.min(
      Number(context.req.query("ms") ?? 800),
      5000,
    )
    const color = /^[0-9a-f]{6}$/i.test(
      context.req.query("color") ?? "",
    )
      ? context.req.query("color")
      : "2060d0"
    await new Promise((resolve) =>
      setTimeout(resolve, delayMilliseconds),
    )
    return context.body(
      `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#${color}"/></svg>`,
      200,
      { "Content-Type": "image/svg+xml" },
    )
  })
  // Everything the server has published to the broker, for command assertions.
  app.get("/__test__/published", (context) =>
    context.json(published),
  )
  app.get("/__test__/external", (context) =>
    context.html(
      '<button type="button">External control</button>',
    ),
  )

  // The same capture the server makes for an image-stream worker, in its own
  // browser, which closes when no frame has been drawn for a while.
  const streamBrowser = createIdleClosingBrowser({
    launch: createChromiumEngine,
    idleCloseMilliseconds: 30_000,
  })
  const streamFrameService = startStreamFrameService({
    browserMode,
    platform,
    captureStreamFrame: streamBrowser.captureStreamFrame,
    port,
  })
  const { injectWebSocket, upgradeWebSocket } =
    browserMode.attach(app, {
      getPlatformTarget: platform.getDeviceTarget,
      getDevicePreloadViewIds:
        platform.getDevicePreloadViewIds,
      streamFrames: streamFrameService.streamFrames,
    })
  attachPlatformSockets({ app, platform, upgradeWebSocket })
  watchDeviceTargets({
    platform,
    browserDeviceIds: config.browserDevices.map(
      (device) => device.id,
    ),
    imageDeviceIds: [],
    onBrowserTargetChanged: browserMode.refreshDeviceTarget,
    onImageTargetRemoved: () => {},
  })
  const server = serve({ fetch: app.fetch, port })
  injectWebSocket(server)

  return {
    close: async () => {
      streamFrameService.stop()
      await streamBrowser.close()
      platform.dispose()
      await new Promise<void>((resolve) => {
        server.close(() => {
          resolve()
        })
      })
    },
  }
}
