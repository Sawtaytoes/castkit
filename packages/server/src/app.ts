import { existsSync } from "node:fs"
import { resolve } from "node:path"
import { VIEW_NAMES } from "@castkit/shared/views/viewNames"
import { createStaticHandler } from "@charcuterie/server"
import { apiReference } from "@scalar/hono-api-reference"
import { Hono } from "hono"
import { bearerAuth } from "hono/bearer-auth"
import { buildOpenApiDocument } from "./api/openapi.ts"
import { SetViewRequestSchema } from "./api/schemas.ts"
import {
  type InkcastConfig,
  parseDeviceDefinition,
} from "./config/env.ts"
import type { MqttPublisher } from "./mqtt/publisher.ts"
import type { Platform } from "./platform/platform.ts"
import { buildLandingPage } from "./platform/platformPages.ts"
import { attachPlatformRoutes } from "./platform/platformRoutes.ts"
import { attachPreviewRoutes } from "./platform/previewProfiles.ts"
import type { PushController } from "./pushController.ts"
import type {
  DeviceDefinition,
  DeviceDefinitionStore,
} from "./state/deviceDefinitionStore.ts"
import type { DeviceStore } from "./state/deviceStore.ts"
import type { RenderTokenStore } from "./state/renderTokenStore.ts"

/** The admin's Vite `base`, matched on a segment boundary. */
const MANAGEMENT_BASE_PATH_REGEX = /^\/manage(?=\/|$)/

/** Where the admin's content-hashed build output is requested from. */
const MANAGEMENT_ASSETS_PATH_PREFIX = "/manage/assets/"

/**
 * The Inkcast HTTP API (Hono). Token-authenticated (a Bearer token, no
 * user/password by preference); `/health` stays open. Lets an
 * agent or HA list devices, fetch the current rendered image, force a refresh,
 * or switch a device's view. The same actions are reachable over MQTT.
 *
 * Image-delivery endpoint: `/render/<token>.png` is public (no token needed);
 * `/api/devices/:id/render` is token-gated and mints single-use render tokens.
 */
/** The broker connection as `/health` reports it. */
export const getMqttStatus = (
  publisher: MqttPublisher | undefined,
) => {
  if (!publisher?.isEnabled) {
    return "disabled"
  }
  return publisher.isConnected
    ? "connected"
    : "disconnected"
}

export const createApp = ({
  config,
  deviceStore,
  deviceDefinitionStore,
  getDeviceSettings,
  onDeviceDefinitionsChanged,
  setDeviceSetting,
  pushController,
  renderTokenStore,
  platform,
}: {
  platform?: Platform
  config: InkcastConfig
  deviceStore: DeviceStore
  deviceDefinitionStore: DeviceDefinitionStore
  getDeviceSettings: (
    deviceId: string,
  ) => Record<string, string> | null
  onDeviceDefinitionsChanged: () => boolean | undefined
  setDeviceSetting: (params: {
    deviceId: string
    kind: string
    payload: string
  }) => Promise<boolean>
  pushController: PushController
  renderTokenStore: RenderTokenStore
}) => {
  const app = new Hono()

  const managementDistDirectory = [
    process.env.CASTKIT_MANAGEMENT_DIST_DIR,
    resolve(import.meta.dirname, "./admin"),
    resolve(import.meta.dirname, "../../admin/dist"),
  ].find((directory): directory is string =>
    Boolean(directory && existsSync(directory)),
  )

  // The management build is one shell for four client-route roots: the
  // entry page `/`, the public library `/views`, a cooking link
  // `/cook/<id>`, and the admin under its Vite base `/manage/`. The
  // server owns every other path, so the roots are named by these
  // mounts rather than by a list of server prefixes. Charcuterie's
  // handler answers GET and HEAD only, serves the shell for an
  // extensionless miss with `no-cache`, and lets a missing file such
  // as `/manage/assets/gone.js` fall through to a 404. The cache
  // bucket is decided on the request path, so the hashed assets are
  // named by their `/manage/assets/` URL.
  if (managementDistDirectory) {
    const serveManagement = createStaticHandler({
      immutablePathPrefixes: [
        MANAGEMENT_ASSETS_PATH_PREFIX,
      ],
      rewriteRequestPath: (path) =>
        path.replace(MANAGEMENT_BASE_PATH_REGEX, ""),
      rootDir: managementDistDirectory,
    })
    app.get("/", serveManagement)
    app.get("/views", serveManagement)
    app.use("/cook/*", serveManagement)
    app.get("/manage", (context) =>
      context.redirect("/manage/"),
    )
    app.use("/manage/*", serveManagement)
  } else {
    // The entry page offers saved displays, management, and API documentation.
    app.get("/", (context) =>
      context.html(buildLandingPage()),
    )
    app.get("/views", (context) =>
      context.redirect("/manage"),
    )
  }

  app.get("/health", (context) =>
    context.json({
      status: "ok",
      views: VIEW_NAMES,
      mqtt: getMqttStatus(platform?.publisher),
    }),
  )

  // The desktop app scans the network for this answer to find CastKit
  // servers, and prefers the public address to the one it found.
  app.get("/api/identity", (context) =>
    context.json({
      product: "castkit",
      publicUrl: config.publicUrl || null,
    }),
  )

  // OpenAPI spec + Scalar docs UI (public — no token needed to read the docs).
  app.get("/openapi.json", (context) =>
    context.json(buildOpenApiDocument({ config })),
  )
  app.get("/api", apiReference({ url: "/openapi.json" }))
  app.get("/docs", (context) => context.redirect("/api"))
  if (platform)
    attachPlatformRoutes({
      app,
      platform,
      apiToken: config.apiToken,
    })

  if (platform)
    attachPreviewRoutes({
      app,
      platform,
      definitions: deviceDefinitionStore,
      pushController,
    })

  // Token-gate the API surface. With no token set (LAN/dev), the API is open.
  if (config.apiToken && !platform) {
    app.use(
      "/api/*",
      bearerAuth({ token: config.apiToken }),
    )
  }

  app.get("/api/devices", (context) =>
    context.json({
      devices: config.devices.map((device) => ({
        id: device.id,
        label: device.label,
        width: device.width,
        height: device.height,
        colorMode: device.colorMode,
        rotation: device.rotation,
        activeView: deviceStore.getActiveView(device.id),
      })),
    }),
  )

  const getIsDeviceDefinition = (
    value: unknown,
  ): value is DeviceDefinition => {
    if (value === null || typeof value !== "object") {
      return false
    }
    const definition = value as Record<string, unknown>
    const isRendererValid =
      definition.renderer === undefined ||
      definition.renderer === "browser"
    return (
      typeof definition.id === "string" &&
      /^[a-z0-9][a-z0-9-]*$/.test(definition.id) &&
      typeof definition.label === "string" &&
      definition.label.length > 0 &&
      typeof definition.mac === "string" &&
      Number.isInteger(definition.width) &&
      Number.isInteger(definition.height) &&
      isRendererValid
    )
  }

  const saveDeviceDefinitions = (
    definitions: readonly DeviceDefinition[],
  ) => {
    const deviceIds = definitions.map((device) => device.id)
    if (new Set(deviceIds).size !== deviceIds.length) {
      throw new Error("Each device must have a unique id.")
    }
    const parsed = definitions.map(parseDeviceDefinition)
    platform?.validateDeviceViews({ definitions: parsed })
    deviceDefinitionStore.replaceAll(parsed)
    return onDeviceDefinitionsChanged() !== false
  }

  app.get("/api/manage/devices", (context) =>
    context.json({
      devices: deviceDefinitionStore.getAll(),
    }),
  )

  app.post("/api/manage/devices", async (context) => {
    const definition = await context.req
      .json()
      .catch(() => null)
    if (!getIsDeviceDefinition(definition)) {
      return context.json(
        { error: "invalid device definition" },
        400,
      )
    }
    try {
      const isRestarting = saveDeviceDefinitions([
        ...deviceDefinitionStore.getAll(),
        definition,
      ])
      return context.json({ isRestarting }, 201)
    } catch (error) {
      return context.json(
        {
          error:
            error instanceof Error
              ? error.message
              : "save failed",
        },
        400,
      )
    }
  })

  app.put("/api/manage/devices/:id", async (context) => {
    const definition = await context.req
      .json()
      .catch(() => null)
    const deviceId = context.req.param("id")
    if (
      !getIsDeviceDefinition(definition) ||
      definition.id !== deviceId
    ) {
      return context.json(
        { error: "invalid device definition" },
        400,
      )
    }
    const definitions = deviceDefinitionStore.getAll()
    if (
      !definitions.some((device) => device.id === deviceId)
    ) {
      return context.json({ error: "unknown device" }, 404)
    }
    try {
      const isRestarting = saveDeviceDefinitions(
        definitions.map((device) =>
          device.id === deviceId ? definition : device,
        ),
      )
      return context.json({ isRestarting })
    } catch (error) {
      return context.json(
        {
          error:
            error instanceof Error
              ? error.message
              : "save failed",
        },
        400,
      )
    }
  })

  app.delete("/api/manage/devices/:id", (context) => {
    const deviceId = context.req.param("id")
    const definitions = deviceDefinitionStore.getAll()
    if (
      !definitions.some((device) => device.id === deviceId)
    ) {
      return context.json({ error: "unknown device" }, 404)
    }
    try {
      const isRestarting = saveDeviceDefinitions(
        definitions.filter(
          (device) => device.id !== deviceId,
        ),
      )
      return context.json({ isRestarting })
    } catch (error) {
      return context.json(
        {
          error:
            error instanceof Error
              ? error.message
              : "save failed",
        },
        400,
      )
    }
  })

  app.get("/api/manage/devices/:id/settings", (context) => {
    const settings = getDeviceSettings(
      context.req.param("id"),
    )
    return settings
      ? context.json({ settings })
      : context.json({ error: "unknown device" }, 404)
  })

  app.put(
    "/api/manage/devices/:id/settings",
    async (context) => {
      const body = await context.req
        .json()
        .catch(() => null)
      if (
        body === null ||
        typeof body !== "object" ||
        !Array.isArray(
          (body as { settings?: unknown }).settings,
        )
      ) {
        return context.json(
          { error: "invalid settings" },
          400,
        )
      }
      const deviceId = context.req.param("id")
      const settings = (
        body as {
          settings: { kind?: unknown; payload?: unknown }[]
        }
      ).settings
      const isApplied = await Promise.all(
        settings.map((setting) =>
          typeof setting.kind === "string" &&
          typeof setting.payload === "string"
            ? setDeviceSetting({
                deviceId,
                kind: setting.kind,
                payload: setting.payload,
              })
            : Promise.resolve(false),
        ),
      )
      return isApplied.every(Boolean)
        ? context.json({ ok: true })
        : context.json({ error: "invalid setting" }, 400)
    },
  )

  app.get("/api/devices/:id/image", async (context) => {
    const deviceId = context.req.param("id")
    // Capture before rendering: renderDevice reads the same effective settings synchronously.
    const rotation =
      getDeviceSettings(deviceId)?.rotation ??
      config.devices.find(
        (device) => device.id === deviceId,
      )?.rotation ??
      0
    const image =
      await pushController.renderDevice(deviceId)
    if (!image) {
      return context.json({ error: "unknown device" }, 404)
    }

    return context.body(new Uint8Array(image), 200, {
      "Content-Type": "image/png",
      "Cache-Control": "no-store",
      "X-CastKit-Rotation": String(rotation),
    })
  })

  app.post("/api/devices/:id/refresh", async (context) => {
    // A manual refresh is an explicit request, so it renders even a display
    // that otherwise renders only when it asks.
    const isPushed = await pushController.pushDevice(
      context.req.param("id"),
      { isRequested: true },
    )
    return isPushed
      ? context.json({ ok: true })
      : context.json({ error: "unknown device" }, 404)
  })

  app.post("/api/devices/:id/view", async (context) => {
    const body = await context.req.json().catch(() => null)
    const parsed = SetViewRequestSchema.safeParse(body)

    if (!parsed.success) {
      return context.json(
        {
          error: `invalid view; allowed: ${VIEW_NAMES.join(", ")}`,
        },
        400,
      )
    }

    const isPushed = await pushController.setView({
      deviceId: context.req.param("id"),
      viewName: parsed.data.view,
    })
    return isPushed
      ? context.json({ ok: true, view: parsed.data.view })
      : context.json({ error: "unknown device" }, 404)
  })

  // HTTP image delivery: render a device's current view and return a single-use
  // token URL. HA uses this to mint URLs for ESPHome clients (M5Paper) that
  // fetch over HTTPS rather than MQTT.
  app.post("/api/devices/:id/render", async (context) => {
    const image = await pushController.renderDevice(
      context.req.param("id"),
    )
    if (!image) {
      return context.json({ error: "unknown device" }, 404)
    }

    const token = renderTokenStore.createToken(image)
    const url = `${config.publicUrl}/render/${token}.png`
    return context.json({ token, url })
  })

  // Public image-delivery endpoint: serve a single-use render token's PNG.
  // Evict the token after the response fully flushes (on close/completion).
  // Tokens are unguessable and consumed on fetch for single-use delivery.
  app.get("/render/:token", async (context) => {
    // The delivery URL is `/render/<token>.png`, so the `:token` path param
    // arrives WITH the `.png` extension — strip it before the store lookup
    // (the store is keyed by the bare token). Without this every fetch 404s.
    const token = context.req
      .param("token")
      .replace(/\.png$/, "")
    const png = renderTokenStore.fetchToken(token)

    if (!png) {
      return context.json(
        { error: "token not found or already used" },
        404,
      )
    }

    // Copy the bytes into a fixed-length response, then evict (single-use).
    // A fixed-length body carries a Content-Length header, which the ESP32
    // `online_image`/`http_request` client REQUIRES: a chunked/streamed reply
    // reports "Size: 0" on-device and the decode stalls forever (panel never
    // paints). We evict on serve rather than after-flush — for a ~40 KB LAN
    // fetch that's a single clean request, and the TTL sweeper still covers a
    // token that's minted but never fetched.
    const body = new Uint8Array(png)
    renderTokenStore.evictToken(token)

    return context.body(body, 200, {
      "Content-Type": "image/png",
      "Content-Length": String(body.byteLength),
      "Cache-Control": "no-store",
    })
  })

  return app
}
