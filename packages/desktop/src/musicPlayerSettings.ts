import { z } from "zod"

/** The port Music Assistant's Sendspin server uses unless it is taken. */
export const defaultSendspinPort = 8927

/** The longest delay Sendspin can ask a player for, in milliseconds. */
export const longestDelay = 5000

// A host name, an IPv4 address, or an IPv6 address: no scheme, no port, no path.
const hostPattern = /^[A-Za-z0-9.:-]+$/

const hostField = z
  .string()
  .max(253)
  .refine(
    (host) => host === "" || hostPattern.test(host),
    "Enter a host name or an IP address, without http:// or a port.",
  )
const portField = z.number().int().min(1).max(65535)
const nameField = z.string().trim().max(60)
const delayField = z.number().int().min(0).max(longestDelay)
/**
 * The chosen sound output, or `null` for the system's default. The name is
 * kept to show the choice while the output is not connected.
 */
const outputField = z
  .object({
    id: z.string().min(1).max(500),
    name: z.string().max(200),
  })
  .nullable()

const musicPlayerSettingsSchema = z.object({
  /** Off until the person turns it on; then remembered. */
  isEnabled: z.boolean().default(false),
  /** The computer running Music Assistant. Empty until found or entered. */
  host: hostField.default(""),
  port: portField.default(defaultSendspinPort),
  /** What Music Assistant calls this player. Empty until first turned on. */
  name: nameField.default(""),
  /**
   * The id Music Assistant keeps this player's settings and groups under.
   * Made once and never changed, or the player would come back as a new one.
   */
  playerId: z.string().max(100).default(""),
  output: outputField.default(null),
  /**
   * How much earlier to play, in milliseconds, to make up for speakers that
   * sound late. Music Assistant shows and changes the same number.
   */
  delayMs: delayField.default(0),
  /** Set from Music Assistant, and kept so a restart does not change it. */
  volume: z.number().int().min(0).max(100).default(50),
  isMuted: z.boolean().default(false),
})

// What the settings page may change. The id is this app's, and the volume
// belongs to Music Assistant.
const musicPlayerChangeSchema = z
  .object({
    isEnabled: z.boolean(),
    host: hostField,
    port: portField,
    name: nameField.min(1, "Enter a name for this player."),
    output: outputField,
    delayMs: delayField,
  })
  .partial()
  .strict()

/** How this computer plays Music Assistant's audio. */
export type MusicPlayerSettings = z.infer<
  typeof musicPlayerSettingsSchema
>

/** A change the settings page may ask for. */
export type MusicPlayerChange = z.infer<
  typeof musicPlayerChangeSchema
>

/** A first launch: not a player, and no server yet. */
export const defaultMusicPlayerSettings: MusicPlayerSettings =
  musicPlayerSettingsSchema.parse({})

/**
 * Saved settings as the state file holds them. A file written before this
 * feature, or one whose settings no longer validate, reads as the defaults.
 */
export const readSavedMusicPlayerSettings = (
  raw: unknown,
): MusicPlayerSettings => {
  const parsed = musicPlayerSettingsSchema.safeParse(
    raw ?? {},
  )
  return parsed.success
    ? parsed.data
    : defaultMusicPlayerSettings
}

/**
 * A change the settings page asks for, applied over the current settings and
 * checked again here. Turning the player on gives it its id and its name.
 */
export const applyMusicPlayerChange = ({
  current,
  change,
  computerName,
  createPlayerId,
}: {
  current: MusicPlayerSettings
  change: unknown
  computerName: string
  createPlayerId: () => string
}):
  | { settings: MusicPlayerSettings }
  | { error: string } => {
  const parsed = musicPlayerChangeSchema.safeParse(change)
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        "The request is malformed.",
    }
  }
  const settings = { ...current, ...parsed.data }
  if (!settings.isEnabled) {
    return { settings }
  }
  if (settings.host === "") {
    return {
      error:
        "Enter the address of the computer that runs Music Assistant.",
    }
  }
  return {
    settings: {
      ...settings,
      name:
        settings.name ||
        computerName.slice(0, 60) ||
        "CastKit",
      playerId: settings.playerId || createPlayerId(),
    },
  }
}

/** Where the player connects: Sendspin's own port and path on the server. */
export const buildSendspinUrl = ({
  host,
  port,
}: Pick<MusicPlayerSettings, "host" | "port">) =>
  `ws://${host.includes(":") ? `[${host}]` : host}:${port}/sendspin`

/** What the player is doing now, for the settings page and the tray. */
export type MusicPlayerStatus =
  | { kind: "off" }
  | { kind: "connecting" }
  | { kind: "ready" }
  | {
      kind: "playing"
      codec: string
      sampleRate: number
      bitDepth: number
      outputName: string
    }
  | { kind: "failed"; message: string }

/** One line that says what the player is doing, or `null` while it is off. */
export const describeMusicPlayerStatus = ({
  status,
  name,
}: {
  status: MusicPlayerStatus
  name: string
}) => {
  switch (status.kind) {
    case "off":
      return null
    case "connecting":
      return "Connecting to Music Assistant…"
    case "ready":
      return `Ready. Music Assistant lists this computer as ${name}.`
    case "playing":
      return `Playing ${status.bitDepth}-bit, ${status.sampleRate / 1000} kHz ${status.codec.toUpperCase()} on ${status.outputName}.`
    case "failed":
      return `Not playing: ${status.message} CastKit keeps trying.`
  }
}
