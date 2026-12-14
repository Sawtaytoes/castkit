import { readFileSync } from "node:fs"
import {
  type DeviceMetadata,
  DITHER_ALGORITHMS,
  PALETTE_BY_COLOR_MODE,
  SEED_DEVICES,
} from "@castkit/core/devices/device"
import type { MqttConnectionConfig } from "@castkit/shared/mqtt/publisher"
import { PIXEL_GRIDS } from "@castkit/shared/panels/pixelGrid"
import { REPAINT_GRADES } from "@castkit/shared/panels/repaint"
import * as z from "zod/mini"
import { deviceViewOverrideSchema } from "./deviceViewOverrideSchema.ts"

/**
 * Runtime configuration, validated from environment variables. Everything
 * house-specific (hostnames, credentials, real device MACs, TLS material) lives
 * here and comes from the gitignored `.env` / device-config file — never from
 * committed source. See `.env.example`.
 *
 * Uses `zod/mini` (the tree-shakeable variant) — available here because Inkcast
 * builds its OpenAPI from zod's native `toJSONSchema`, not `@hono/zod-openapi`.
 */

const EnvSchema = z.object({
  PORT: z._default(z.coerce.number(), 8788),
  INKCAST_API_TOKEN: z._default(z.string(), ""),
  INKCAST_RENDER_ENGINE: z._default(
    z.enum(["chromium", "satori"]),
    "satori",
  ),
  INKCAST_DEVICES_FILE: z.optional(z.string()),
  CASTKIT_PLATFORM_FILE: z.optional(z.string()),
  CASTKIT_STREAM_WORKERS_FILE: z.optional(z.string()),
  // Public base URL browser-mode devices are told to load (the HA "URL"
  // diagnostic sensor), e.g. https://castkit.example.com — empty in dev.
  CASTKIT_PUBLIC_URL: z._default(z.string(), ""),
  MQTT_URL: z._default(z.string(), ""),
  MQTT_USERNAME: z._default(z.string(), ""),
  MQTT_PASSWORD: z._default(z.string(), ""),
  MQTT_CA_FILE: z.optional(z.string()),
  MQTT_REJECT_UNAUTHORIZED: z._default(
    z.enum(["true", "false"]),
    "true",
  ),
  MQTT_DISCOVERY_PREFIX: z._default(
    z.string(),
    "homeassistant",
  ),
  MQTT_NODE_ID: z._default(z.string(), "inkcast"),
  MQTT_BASE_TOPIC: z._default(z.string(), "inkcast"),
  // Inkcast never connects to Home Assistant. HA PUSHES each display's
  // now-playing / weather / agenda data over MQTT
  // (`inkcast/<device>/{now_playing,weather,agenda}/set`) and Inkcast renders
  // it — so there is no HA URL/token/entity env. See docs/decisions/
  // 2026-07-04-inkcast-renders-ha-pushed-data-not-reads-ha.md. All user-tunable
  // display settings are HA/MQTT config entities, never env vars — see
  // 2026-07-03-user-tunable-view-settings-are-ha-config-entities.md.
  IMMICH_URL: z._default(z.string(), ""),
  IMMICH_API_TOKEN: z._default(z.string(), ""),
  // NOTE: the Photo Frame wire format + lossy quality are HA/MQTT config
  // entities (global default on the Inkcast Server device + a per-display
  // override), resolved live in index.ts — NOT env vars. Same rule as the
  // photo interval / recency / weather entity above. See docs/decisions/
  // 2026-07-03-user-tunable-view-settings-are-ha-config-entities.md.
})

/**
 * A device as written in the gitignored devices file. Palette is derived from
 * `colorMode`, so a real deployment never has to hand-write RGB triples.
 */
/**
 * Read a devices file written before the 2026-09-14 American-spelling rename.
 *
 * The rename is a source-code rule, not a licence to invalidate a file the
 * owner already has on disk. A deployed `castkit.config.json` carries
 * `colourMode: "mono" | "e6"`, `colour: "full"` and `shape: "rect"`, and a
 * plain `zod.parse` of the new schema REJECTS all three — the server would not
 * boot, and the first symptom would be a dead fleet rather than a helpful
 * error.
 *
 * So the reader accepts both spellings and normalizes to the new one. The old
 * key wins nothing: when both are present the NEW key is authoritative, because
 * that is the one an admin-panel write produced most recently.
 *
 * This is a read-side shim and it is meant to be permanent. It costs one object
 * copy per device at boot, and removing it would break any deployment that has
 * not re-saved its config since the rename — which is not something this repo
 * can observe.
 */
export const migrateLegacyDeviceEntry = (
  entry: Record<string, unknown>,
): Record<string, unknown> => {
  const migrated = { ...entry }

  const renameKey = (
    legacyKey: string,
    currentKey: string,
  ) => {
    if (
      legacyKey in migrated &&
      !(currentKey in migrated)
    ) {
      migrated[currentKey] = migrated[legacyKey]
    }
    delete migrated[legacyKey]
  }

  renameKey("colourMode", "colorMode")
  renameKey("colour", "color")

  const renameValue = (
    key: string,
    legacyValues: Record<string, string>,
  ) => {
    const value = migrated[key]
    if (
      typeof value === "string" &&
      value in legacyValues
    ) {
      migrated[key] = legacyValues[value]
    }
  }

  renameValue("colorMode", {
    mono: "monochrome",
    grey: "grayscale",
    greyscale: "grayscale",
    e6: "spectra6",
  })
  renameValue("color", {
    mono: "monochrome",
    grey: "grayscale",
    greyscale: "grayscale",
    e6: "spectra6",
  })
  renameValue("shape", { rect: "rectangle" })

  return migrated
}

const DeviceConfigSchema = z.object({
  viewOverrides: deviceViewOverrideSchema,
  id: z.string(),
  label: z.string(),
  mac: z.string(),
  width: z.int().check(z.positive()),
  height: z.int().check(z.positive()),
  colorMode: z.enum([
    "monochrome",
    "grayscale",
    "grayscale4",
    "spectra6",
  ]),
  rotation: z._default(
    z.union([
      z.literal(0),
      z.literal(90),
      z.literal(180),
      z.literal(270),
    ]),
    0,
  ),
  ditherProfile: z._default(
    z.object({
      algorithm: z.enum(DITHER_ALGORITHMS),
      supersampleFactor: z.number().check(z.positive()),
    }),
    { algorithm: "floyd-steinberg", supersampleFactor: 2 },
  ),
  // Optional: "http-pull" panels (ESPHome M5Paper) get a render-URL published
  // to <base>/image_url instead of MQTT image bytes. Absent = "mqtt-image".
  imageDelivery: z.optional(
    z.enum(["mqtt-image", "http-pull"]),
  ),
  // Optional: "request" renders only when the display asks on
  // <base>/refresh/set (a deep-sleeping client such as the Watchy). Absent =
  // "update", which re-renders on every clock minute and data change.
  renderOn: z.optional(z.enum(["update", "request"])),
  // Optional: seeds the Photo Frame people filter when the broker has no
  // retained value. NOT a live setting — HA owns that. See DeviceMetadata.
  photoPeople: z.optional(z.array(z.string())),
  // Axis A: how long the glass takes to show a new frame. Absent = inferred
  // from `imageDelivery` and `colorMode`; see `getDefaultRepaint`.
  repaint: z.optional(z.enum(REPAINT_GRADES)),
  // Axis A: whether the panel carries a cell. Absent = false, which is right
  // for every panel in the fleet except the M5Paper.
  hasBattery: z._default(z.boolean(), false),
  // Axis B: how THIS unit is supplied. Absent = `wired`, because a panel
  // nobody has said anything about is plugged in — including the M5Paper,
  // which has a cell and is on a lead today.
  power: z._default(z.enum(["wired", "battery"]), "wired"),
})

/**
 * A browser-mode (Slatecast) device as written in the devices file: static
 * capabilities only. Everything runtime-tunable (orientation, theme) is an
 * HA/MQTT config knob, and the active view is HA-driven — same rules as image
 * devices. `renderer: "browser"` is the discriminator in the shared file.
 */
const BrowserDeviceConfigSchema = z.object({
  viewOverrides: deviceViewOverrideSchema,
  renderer: z.literal("browser"),
  id: z.string(),
  label: z.string(),
  mac: z.string(),
  width: z.int().check(z.positive()),
  height: z.int().check(z.positive()),
  shape: z._default(
    z.enum(["square", "round", "rectangle"]),
    "rectangle",
  ),
  hasTouch: z._default(z.boolean(), false),
  // The edge drawer is an installation choice. Touch capability alone must
  // not place navigation controls over every view on every panel.
  hasViewDrawer: z._default(z.boolean(), false),
  contrast: z.optional(
    z.enum(["standard", "darker", "high"]),
  ),
  color: z._default(
    z.enum([
      "monochrome",
      "grayscale",
      "grayscale4",
      "spectra6",
      "full",
    ]),
    "full",
  ),
  hasMqttBacklight: z._default(z.boolean(), true),
  hasRemoteBacklight: z._default(z.boolean(), false),
  hasRemoteAmbientLight: z._default(z.boolean(), false),
  /*
   * Axis A panel facts. All three are OPTIONAL and all three are derived when
   * absent — see `resolveBrowserPanelProperties`. A devices file written
   * before 2026-09-14 carries none of them, and a live-browser panel's honest
   * values are derivable from what it already carries, so requiring them would
   * have shipped a stamp that stayed empty until every deployment was
   * hand-edited.
   */
  repaint: z.optional(z.enum(REPAINT_GRADES)),
  hasPanelDithering: z.optional(z.boolean()),
  pixelGrid: z.optional(z.enum(PIXEL_GRIDS)),
  rotation: z._default(
    z.union([
      z.literal(0),
      z.literal(90),
      z.literal(180),
      z.literal(270),
    ]),
    0,
  ),
  externalViews: z._default(
    z.array(
      z.object({
        name: z.string(),
        url: z.url(),
        // Page zoom for the framed application. An app laid out for a
        // lower-density screen reads too small on a dense panel; the frame
        // then gives it a smaller CSS viewport at a higher pixel ratio.
        zoom: z.optional(
          z.number().check(z.gte(0.5), z.lte(4)),
        ),
        // Probed server-side. While it does not answer 2xx the panel shows a
        // placeholder instead of the frame, so a proxy's 502 page never
        // reaches the glass. Absent = the frame is always shown.
        healthUrl: z.optional(z.url()),
      }),
    ),
    [],
  ),
  // Absent preserves the historical behavior: every compatible view is
  // offered. A configured list is an ordered allow-list by display name.
  views: z.optional(z.array(z.string())),
  // The platform channel (type `spools.v1`) that feeds this panel's Filament
  // Spool Scale view and performs its spool actions. The channel's source
  // holds the dashboard credential; the panel never sees it. Absent means the
  // view has no data and is offered with an empty scale.
  spoolsChannel: z.optional(z.string()),
  printQueueChannel: z.optional(z.string()),
  // The client-id requested from the house by a leftward navigation gesture.
  leftSwipeViewId: z.optional(z.string()),
})

export type BrowserDeviceConfig = z.infer<
  typeof BrowserDeviceConfigSchema
>

/**
 * A device as the server runs it: just the core render metadata. There is no
 * per-device data-source wiring — Home Assistant pushes each display's view
 * data over MQTT, keyed by device id.
 */
export type ConfiguredDevice = DeviceMetadata

const expandDevice = (
  deviceConfig: z.infer<typeof DeviceConfigSchema>,
) => ({
  ...deviceConfig,
  palette: PALETTE_BY_COLOR_MODE[deviceConfig.colorMode],
})

/** Validate saved definitions with the same rules used at startup. */
export const parseDeviceDefinition = (value: unknown) => {
  const entry = migrateLegacyDeviceEntry(
    z.record(z.string(), z.unknown()).parse(value),
  )
  return entry.renderer === "browser"
    ? BrowserDeviceConfigSchema.parse(entry)
    : expandDevice(DeviceConfigSchema.parse(entry))
}

/**
 * Load the real devices from the config file, or fall back to the examples.
 * One file holds both client modes; `renderer: "browser"` entries become
 * browser devices, everything else parses as an image (ePaper) device.
 */
const loadDevices = (
  devicesFile: string | undefined,
): {
  imageDevices: readonly ConfiguredDevice[]
  browserDevices: readonly BrowserDeviceConfig[]
} => {
  if (!devicesFile) {
    return {
      imageDevices: SEED_DEVICES,
      browserDevices: [],
    }
  }

  const rawEntries = z
    .array(z.record(z.string(), z.unknown()))
    .parse(JSON.parse(readFileSync(devicesFile, "utf8")))
    .map(migrateLegacyDeviceEntry)

  const imageDevices = rawEntries
    .filter((entry) => entry.renderer !== "browser")
    .map((entry) =>
      expandDevice(DeviceConfigSchema.parse(entry)),
    )
  const browserDevices = rawEntries
    .filter((entry) => entry.renderer === "browser")
    .map((entry) => BrowserDeviceConfigSchema.parse(entry))

  return { imageDevices, browserDevices }
}

export type MqttConfig = MqttConnectionConfig & {
  discoveryPrefix: string
  nodeId: string
  baseTopic: string
}

export type ImmichSettings = {
  url: string
  apiKey: string
}

export type InkcastConfig = {
  port: number
  apiToken: string
  renderEngine: "chromium" | "satori"
  devices: readonly ConfiguredDevice[]
  browserDevices: readonly BrowserDeviceConfig[]
  /** Persistent JSON file owned by the device-management UI. */
  devicesFile: string | undefined
  streamWorkersFile?: string
  platformFile?: string
  /** Public base URL browser devices load, e.g. https://castkit.example.com. */
  publicUrl: string
  mqtt: MqttConfig
  immich: ImmichSettings
}

/** Parse + validate configuration from `process.env`. Throws on bad input. */
export const loadConfig = (
  environment: NodeJS.ProcessEnv = process.env,
): InkcastConfig => {
  const parsed = EnvSchema.parse(environment)
  const { imageDevices, browserDevices } = loadDevices(
    parsed.INKCAST_DEVICES_FILE,
  )

  return {
    port: parsed.PORT,
    streamWorkersFile: parsed.CASTKIT_STREAM_WORKERS_FILE,
    apiToken: parsed.INKCAST_API_TOKEN,
    renderEngine: parsed.INKCAST_RENDER_ENGINE,
    devices: imageDevices,
    browserDevices,
    devicesFile: parsed.INKCAST_DEVICES_FILE,
    platformFile:
      parsed.CASTKIT_PLATFORM_FILE ??
      (parsed.INKCAST_DEVICES_FILE
        ? `${parsed.INKCAST_DEVICES_FILE}.platform.json`
        : "./data/platform.json"),
    publicUrl: parsed.CASTKIT_PUBLIC_URL,
    mqtt: {
      url: parsed.MQTT_URL,
      username: parsed.MQTT_USERNAME,
      password: parsed.MQTT_PASSWORD,
      caFile: parsed.MQTT_CA_FILE,
      isRejectUnauthorized:
        parsed.MQTT_REJECT_UNAUTHORIZED === "true",
      discoveryPrefix: parsed.MQTT_DISCOVERY_PREFIX,
      nodeId: parsed.MQTT_NODE_ID,
      baseTopic: parsed.MQTT_BASE_TOPIC,
    },
    immich: {
      url: parsed.IMMICH_URL,
      apiKey: parsed.IMMICH_API_TOKEN,
    },
  }
}
