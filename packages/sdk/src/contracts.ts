import { z } from "zod"
import {
  recipeDisplaySchema,
  recipeSchema,
} from "./recipe.ts"

/** Stable names for the versioned data contracts shared by every renderer. */
export const CONTRACT_TYPES = [
  "recipe.v1",
  "now-playing.v1",
  "queue.v1",
  "queue-picker.v1",
  "printers.v1",
  "rip-deck.v1",
  "agenda.v1",
  "images.v1",
  "weather.v1",
  "entities.v1",
  "cameras.v1",
  "points.v1",
  "kids-points.v1",
  "points-history.v1",
  "ai-usage.v1",
  "time.v1",
  "spools.v1",
  "ams.v1",
  "cutters.v1",
  "music-player.v1",
  "announcements.v1",
  "camera-alert.v1",
  "servers.v1",
  "scoreboard.v1",
] as const
/** An independently configured provider; secrets never belong in this DTO. */
export type SourceDefinition = {
  tags?: string[]
  id: string
  name: string
  adapter: string
  settings: Record<string, unknown>
  isEnabled: boolean
}
/** A named, source-independent selection of typed data. */
export type ChannelDefinition = {
  tags?: string[]
  id: string
  name: string
  sourceId: string
  type: string
  settings: Record<string, unknown>
}
/** Last valid channel value plus availability. */
export type ChannelSnapshot = {
  id: string
  type: string
  data: unknown
  status: "waiting" | "ready" | "stale" | "error"
  updatedAt?: string
  error?: string
}
/** Input bindings and presentation settings for one component. */
export type ViewPanel = {
  id: string
  specId: string
  bindings: Record<string, string>
  settings: Record<string, unknown>
}
/** A reusable composition that can be assigned to any compatible display. */
export type ViewDefinition = {
  /** Preferred preview dimensions; live displays still use their own geometry. */
  intendedViewport?: { width: number; height: number }
  tags?: string[]
  id: string
  name: string
  layout:
    | "single"
    | "split"
    | "grid"
    | "cards"
    | "rail"
    | "adaptive"
  panels: ViewPanel[]
  theme: "auto" | "light" | "dark"
  appearance?: {
    fontFamily?: string
    accentColor?: string
    backgroundColor?: string
    textColor?: string
  }
  access: "public" | "pin"
  isControlEnabled: boolean
  /**
   * Show only the panels that have something active, and one line when none
   * has: no rip running, every plate cleared, nothing playing. The server
   * answers activity per panel from the bound channel's data (see
   * `viewActivity.ts`); a panel whose contract has no idle state is always
   * active.
   */
  isActiveOnly?: boolean
  sessionMinutes?: number
  hasPin?: boolean
}
/** A stable URL whose current view can change through automation. */
export type ScreenDefinition = {
  tags?: string[]
  id: string
  name: string
  defaultViewId: string
  viewIds: string[]
  activeViewId?: string
  access: "public" | "pin"
  sessionMinutes?: number
  hasPin?: boolean
}

const safeUrl = z
  .string()
  .refine(
    (value) =>
      (value.startsWith("/") && !value.startsWith("//")) ||
      /^https?:\/\//i.test(value),
    "Expected an HTTP URL or an origin-relative path",
  )
const finiteNumber = z.number().finite()
const nowPlaying = z.object({
  artist: z.string(),
  entityId: z.string().optional(),
  title: z.string(),
  album: z.string().optional(),
  isPlaying: z.boolean(),
  artworkPath: safeUrl.optional(),
  positionSeconds: finiteNumber.optional(),
  positionUpdatedAtMs: finiteNumber.optional(),
  durationSeconds: finiteNumber.optional(),
  volume: finiteNumber.min(0).max(1).optional(),
  isMuted: z.boolean().optional(),
})
const printer = z.object({
  id: z.string(),
  name: z.string(),
  jobName: z.string(),
  percent: finiteNumber.min(0).max(100),
  state: z.enum([
    "preparing",
    "printing",
    "paused",
    "finished",
    "failed",
  ]),
  currentLayer: finiteNumber.optional(),
  totalLayers: finiteNumber.optional(),
  remainingMinutes: finiteNumber.optional(),
  finishAtMs: finiteNumber.optional(),
  thumbnailPath: safeUrl.optional(),
  cameraPath: safeUrl.optional(),
  cameraIsLive: z.boolean().optional(),
  cameraFormat: z.enum(["hls", "mjpeg"]).optional(),
  filamentText: z.string().optional(),
  filamentColor: z.string().optional(),
  filaments: z
    .array(
      z.object({
        name: z.string().optional(),
        color: z
          .string()
          .regex(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/)
          .optional(),
        colorName: z.string().optional(),
        rgba: z
          .string()
          .regex(/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/)
          .optional(),
        extraColors: z
          .array(
            z
              .string()
              .regex(/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/),
          )
          .optional(),
        effectType: z.string().optional(),
        brand: z.string().optional(),
        location: z.string(),
      }),
    )
    .max(32)
    .optional(),
  nozzleText: z.string().optional(),
  problemText: z.string().optional(),
})
const ripBay = z.object({
  id: z.string(),
  name: z.string(),
  slotNumber: finiteNumber.int().positive().optional(),
  state: z.string(),
  title: z.string(),
  percent: finiteNumber.min(0).max(100),
  remainingSeconds: finiteNumber.optional(),
  posterUrl: safeUrl.optional(),
  problemText: z.string().optional(),
  actions: z.array(z.string()),
  hasDisc: z.boolean(),
  isPresent: z.boolean(),
  isQuarantined: z.boolean(),
  lastTrayCommand: z.string().optional(),
  jobId: z.string().optional(),
  phase: z.string().optional(),
  outcome: z.string().optional(),
  startedAt: z.string().optional(),
  finishedAt: z.string().optional(),
})
/**
 * One quota window of one AI subscription — a five-hour session limit, a weekly
 * limit, a monthly allowance.
 *
 * `percentUsed` is optional because a provider can report that a window exists
 * and still not say how much of it is gone. A window with no percentage is
 * drawn as a labelled row without a bar, which is more honest than a bar at
 * zero.
 */
const usageWindow = z.object({
  id: z.string(),
  label: z.string(),
  percentUsed: finiteNumber.min(0).max(100).optional(),
  resetsAtMs: finiteNumber.optional(),
  usedText: z.string().optional(),
  /**
   * How long the window itself is, which is NOT derivable from `resetsAtMs`.
   * A reset time says when the counter next clears; it says nothing about the
   * span being counted. A five-hour session window one minute old resets
   * further out than a weekly window on its last day, so ordering by reset
   * time puts the session limit above the weekly one roughly half the time.
   *
   * The view reads this to decide which window is the provider's headline.
   * Optional because a provider may describe a window we cannot classify, and
   * an unclassified window is better than a guessed one.
   */
  periodHours: finiteNumber.positive().optional(),
})
/**
 * A provider's product mark, sent by the producer with its usage so a view
 * keeps no table of logos of its own. SVG path data in its own view box; the
 * paths fill with the current color, or, when `strokeWidth` is set, draw as
 * an outline with round caps and joins. `opacity` lets a two-tone mark draw
 * in one color.
 */
export const usageMarkSchema = z.object({
  /** "minX minY width height"; a zero width or height would draw nothing. */
  viewBox: z
    .string()
    .regex(
      /^-?\d+(\.\d+)? -?\d+(\.\d+)? \d+(\.\d+)? \d+(\.\d+)?$/,
    )
    .refine((viewBox) =>
      viewBox
        .split(" ")
        .slice(2)
        .every((size) => Number(size) > 0),
    ),
  paths: z
    .array(
      z.object({
        d: z.string().min(1),
        opacity: finiteNumber.min(0).max(1).optional(),
      }),
    )
    .min(1),
  strokeWidth: finiteNumber.positive().optional(),
  /**
   * The logo's own color. Absent for a logo that is black or white, which
   * draws in the current color. A color that does not fit is dropped alone, so
   * the mark still draws.
   */
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional()
    .catch(undefined),
})
const usageProvider = z.object({
  id: z.string(),
  name: z.string(),
  /**
   * Absent when the producer sends none; the view then draws no mark. A mark
   * that does not fit is dropped here, at the contract, so one bad logo never
   * rejects the update or loses the usage beside it, whichever way the
   * snapshot arrives.
   */
  mark: usageMarkSchema.optional().catch(undefined),
  windows: z.array(usageWindow),
  isOk: z.boolean(),
  planText: z.string().optional(),
  problemText: z.string().optional(),
  /** The producer served its last good answer while the provider was unreachable. */
  isCached: z.boolean().optional(),
  /**
   * When this account was last used, from the producer's own evidence. It is
   * separate from the quota windows, which can stay flat while the account
   * works. Absent when the producer does not know.
   */
  lastActiveAtMs: finiteNumber.optional(),
})
/**
 * One child on a household points board: what they have today against the
 * day's goal. `color` is the identity color the household already uses for
 * that child (their cards, their charts); the view draws it as a stripe and a
 * bar, never as text, because a pale identity color is unreadable as type on
 * a light scheme.
 */
const kidPoints = z.object({
  id: z.string(),
  /** Zero-based manual order supplied by the points producer. */
  displayOrder: finiteNumber.int().nonnegative().optional(),
  name: z.string(),
  pointsToday: finiteNumber,
  goal: finiteNumber.positive().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  lastTask: z.string().optional(),
  /** Producer-local day and timezone for the complete daily task snapshot. */
  day: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  timeZone: z.string().optional(),
  /** Completed task entries; the producer excludes voids and reversed awards. */
  tasksToday: z
    .array(
      z.object({
        id: z.string(),
        name: z.string().min(1),
        atMs: finiteNumber,
        points: finiteNumber,
        minutes: finiteNumber.nonnegative().optional(),
      }),
    )
    .optional(),
  /** A timed card that is running now, and when it started. */
  activeTask: z
    .object({
      name: z.string(),
      startedAtMs: finiteNumber,
      /** Reader where this timed activity started. */
      reader: z.string().optional(),
      /** Minutes completed today before this running session. */
      bankedMinutes: finiteNumber.nonnegative().optional(),
      goalMinutes: finiteNumber.positive().optional(),
      isCountdown: z.boolean().optional(),
    })
    .optional(),
})
/**
 * The most recent card scan. `result` is the producer's outcome reduced to
 * the four things a display draws differently: points paid, a refusal (too
 * early, already done), and a timer starting or stopping.
 */
const kidScan = z.object({
  kidId: z.string(),
  result: z.enum([
    "awarded",
    "refused",
    "started",
    "stopped",
    "progress",
  ]),
  points: finiteNumber,
  taskName: z.string().optional(),
  message: z.string().optional(),
  reader: z.string().optional(),
  atMs: finiteNumber,
})
const entity = z.object({
  id: z.string(),
  name: z.string(),
  state: z.string(),
  domain: z.string(),
  attributes: z.record(z.string(), z.unknown()),
  actions: z.array(z.string()),
})
/** Runtime schemas strip unknown fields before data reaches an extension. */

const hexColor = z
  .string()
  .regex(
    /^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/,
    "Expected 6 or 8 hex digits",
  )
/**
 * One inventory spool. `remainingGrams` is the dashboard's own count
 * (label weight minus what it has charged), never the scale; the scale is a
 * separate fact on the channel and the view shows the two side by side.
 * `rgba` keeps its alpha: below `FF` the filament is translucent and a swatch
 * draws it on a checkerboard.
 */
const spool = z.object({
  id: z.string(),
  brand: z.string().optional(),
  material: z.string(),
  subtype: z.string().optional(),
  colorName: z.string().optional(),
  rgba: hexColor.optional(),
  extraColors: z.array(hexColor).optional(),
  effectType: z.string().optional(),
  labelWeightGrams: finiteNumber,
  coreWeightGrams: finiteNumber,
  remainingGrams: finiteNumber,
  lastScaleGrams: finiteNumber.optional(),
  lastWeighedAtMs: finiteNumber.optional(),
  tagUid: z.string().optional(),
  trayUuid: z.string().optional(),
  tagType: z.string().optional(),
  location: z
    .object({
      printerId: z.string(),
      printerName: z.string(),
      amsId: finiteNumber,
      trayId: finiteNumber,
    })
    .optional(),
})
/**
 * One AMS tray. `read` is a spool the source identified from either the AMS
 * tag or its inventory assignment; `untagged` is a spool the AMS can see but
 * the source cannot identify, which is not the same thing as `empty`, a slot
 * with nothing in it.
 */
const amsTray = z.object({
  id: finiteNumber,
  state: z.enum(["read", "untagged", "empty"]),
  material: z.string().optional(),
  subtype: z.string().optional(),
  colorName: z.string().optional(),
  rgba: hexColor.optional(),
  remainPercent: finiteNumber.optional(),
  spoolId: z.string().optional(),
  kValue: finiteNumber.nonnegative().optional(),
})
const amsUnit = z.object({
  id: finiteNumber,
  label: z.string(),
  humidityPercent: finiteNumber.optional(),
  temperatureCelsius: finiteNumber.optional(),
  trays: z.array(amsTray),
})
const spoolsPrinter = z.object({
  id: z.string(),
  name: z.string(),
  isOnline: z.boolean(),
  model: z.string().optional(),
  imagePath: safeUrl.optional(),
  ams: z.array(amsUnit),
})
/**
 * SVG path data and nothing else: commands, numbers, separators. A cut
 * preview is drawn as `<path d>` attributes, never as markup, so a source
 * cannot smuggle an element or a script into the panel.
 */
const svgPathData = z
  .string()
  .max(200_000)
  .regex(/^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\s-]*$/)
/**
 * One send to a vinyl or paper cutter. The cutter reports nothing back once
 * the bytes are in its buffer, so `expectedDoneAtMs` is the source's ESTIMATE
 * of when the blade stops, and a `done` job is finished by that estimate, not
 * by anything the machine said. `isTrace` is a blade-up outline move.
 */
const cutterJob = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum([
    "queued",
    "sent",
    "cutting",
    "done",
    "failed",
    "canceled",
  ]),
  isTrace: z.boolean(),
  createdAtMs: finiteNumber,
  writtenAtMs: finiteNumber.optional(),
  expectedDoneAtMs: finiteNumber.optional(),
  finishedAtMs: finiteNumber.optional(),
  estimateSeconds: finiteNumber.nonnegative().optional(),
  cutLengthMm: finiteNumber.nonnegative().optional(),
  problemText: z.string().optional(),
  preview: z
    .object({
      sheet: z.object({
        widthMm: finiteNumber.positive(),
        heightMm: finiteNumber.positive(),
      }),
      boundsMm: z.object({
        x: finiteNumber,
        y: finiteNumber,
        width: finiteNumber.nonnegative(),
        height: finiteNumber.nonnegative(),
      }),
      paths: z
        .array(
          z.object({
            d: svgPathData,
            kind: z.enum(["cut", "weedbox", "outline"]),
          }),
        )
        .max(4000),
    })
    .optional(),
})
/**
 * One cutter on one USB cable. `isOnline` is the host that drives it;
 * `isCutterConnected` is the machine itself answering on that cable, so a
 * cutter that is switched off reads online and not connected.
 */
const cutter = z.object({
  id: z.string(),
  name: z.string(),
  hostLabel: z.string().optional(),
  firmwareVersion: z.string().optional(),
  isOnline: z.boolean(),
  isCutterConnected: z.boolean(),
  updatedAtMs: finiteNumber.optional(),
  imagePath: safeUrl.optional(),
  currentJob: cutterJob.optional(),
  recentJobs: z.array(cutterJob).max(10),
})
/**
 * One row of a music queue. `queueItemId` is the source's own identifier for
 * the row, so a request to play it names the row and never a position that
 * may have moved since the panel drew it.
 */
const musicQueueItem = z.object({
  queueItemId: z.string().min(1),
  index: z.number().int().nonnegative(),
  title: z.string(),
  artist: z.string(),
  album: z.string().optional(),
  durationSeconds: finiteNumber.nonnegative().optional(),
  artworkPath: safeUrl.optional(),
  isAvailable: z.boolean(),
})
const musicPlayerState = z.enum([
  "playing",
  "paused",
  "idle",
  "unavailable",
])
/**
 * A music player, its queue and what the current track carries: a waveform
 * of loudness from 0 to 1 across the whole track, and lyrics. Synced lyric
 * lines carry `startSeconds`; plain lyrics carry none, and a view must not
 * offer to seek to them.
 */
const musicPlayer = z.object({
  player: z
    .object({
      id: z.string().min(1),
      name: z.string(),
      state: musicPlayerState,
      isAnnouncing: z.boolean().optional(),
      volume: finiteNumber.min(0).max(100).optional(),
      isMuted: z.boolean().optional(),
      isGroup: z.boolean(),
      isMemberControlAvailable: z.boolean(),
      members: z
        .array(
          z.object({
            id: z.string().min(1),
            name: z.string(),
            isMember: z.boolean(),
            isAvailable: z.boolean(),
          }),
        )
        .max(200),
    })
    .optional(),
  players: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string(),
        state: musicPlayerState,
        isGroup: z.boolean(),
      }),
    )
    .max(200),
  isAutomaticSelection: z.boolean(),
  queue: z
    .object({
      id: z.string().min(1),
      itemCount: z.number().int().nonnegative(),
      currentIndex: z
        .number()
        .int()
        .nonnegative()
        .optional(),
      isShuffled: z.boolean(),
      repeat: z.enum(["off", "one", "all"]),
      items: z.array(musicQueueItem).max(100),
    })
    .optional(),
  current: musicQueueItem
    .extend({ isFavorite: z.boolean() })
    .optional(),
  positionSeconds: finiteNumber.nonnegative().optional(),
  positionUpdatedAtMs: finiteNumber.optional(),
  waveform: z
    .array(finiteNumber.min(0).max(1))
    .max(1000)
    .optional(),
  lyrics: z
    .object({
      isSynced: z.boolean(),
      lines: z
        .array(
          z.object({
            startSeconds: finiteNumber
              .nonnegative()
              .optional(),
            text: z.string().max(1000),
          }),
        )
        .max(2000),
    })
    .optional(),
})
/**
 * A spoken or visual announcement that temporarily claims fullscreen focus on
 * instant displays instead of surfacing music track metadata.
 */
const announcement = z.object({
  id: z.string().min(1).max(200),
  message: z.string().min(1).max(2000),
  title: z.string().max(200).optional(),
  target: z.string().max(200).optional(),
  targets: z
    .array(z.string().min(1).max(200))
    .max(50)
    .optional(),
  atMs: finiteNumber,
  durationSeconds: finiteNumber
    .positive()
    .max(30)
    .optional(),
})
const announcements = z.object({
  current: announcement.optional(),
})
/**
 * Priority camera alert trigger state published by an automation when a camera
 * should temporarily take fullscreen overlay focus above announcements and music.
 */
const cameraAlert = z.object({
  isActive: z.boolean(),
  id: z.string().min(1).max(200).optional(),
  label: z.string().max(200).optional(),
  reason: z.string().max(200).optional(),
  atMs: finiteNumber.optional(),
  durationSeconds: finiteNumber
    .positive()
    .max(300)
    .optional(),
  expiresAtMs: finiteNumber.optional(),
})
/** One of the ten numbered categorical colors that every theme draws. */
const categoricalColor = z.number().int().min(1).max(10)
const scoreboardText = z.string().max(120)
const scoreboardPlayer = z.object({
  id: z.string().min(1).max(200),
  name: scoreboardText,
  /** 1 for the first. Null when nobody can tell who is ahead. */
  place: z.number().int().positive().nullable().optional(),
  /** What the player has, such as "31" or "2". The producer formats it. */
  value: z.string().max(24),
  /** What the value is, such as "of 3 goals". Leave it out for points. */
  label: z.string().max(40).optional(),
  isUnsure: z.boolean().optional(),
  isTurn: z.boolean().optional(),
  isWinner: z.boolean().optional(),
  color: categoricalColor.optional(),
})
const scoreboardRacer = z.object({
  id: z.string().min(1).max(200),
  name: scoreboardText,
  /** The place at the end of a race. Null while it runs. */
  place: z.number().int().positive().nullable().optional(),
  isUnsure: z.boolean().optional(),
  isOut: z.boolean().optional(),
  color: categoricalColor.optional(),
})
const scoreboardNotice = z.object({
  id: z.string().min(1).max(200),
  /** `says` holds words for a short time; `check` stays until settled. */
  kind: z.enum(["says", "check"]),
  text: z.string().max(600),
})
/**
 * The score of a game that people play now, from any producer. Nothing may
 * show it after `expiresAtMs`, so a producer that stopped cannot hold a
 * display; a game that goes on sends its score again before then.
 */
const scoreboard = z.discriminatedUnion("isActive", [
  z.object({
    isActive: z.literal(false),
    expiresAtMs: finiteNumber.optional(),
  }),
  z.object({
    isActive: z.literal(true),
    expiresAtMs: finiteNumber,
    title: scoreboardText,
    subtitle: scoreboardText.optional(),
    players: z.array(scoreboardPlayer).max(24),
    /** Racers from first to last, for a game with a track. */
    order: z.array(scoreboardRacer).max(24).optional(),
    /** Who won, such as "Amber wins". */
    result: scoreboardText.optional(),
    notices: z.array(scoreboardNotice).max(8).optional(),
  }),
])
const serverCoreThread = z.object({
  primaryPercent: finiteNumber.min(0).max(100),
  secondaryPercent: finiteNumber
    .min(0)
    .max(100)
    .nullable()
    .optional(),
})
const serverPool = z.object({
  name: z.string().min(1).max(120),
  usedPercent: finiteNumber.min(0).max(100),
  detailText: z.string().max(160).optional(),
  statusText: z.string().trim().min(1).max(60).optional(),
  isHealthy: z.boolean().optional(),
  isScrubOverdue: z.boolean().optional(),
  diskErrors: finiteNumber.int().min(0).optional(),
})
const serverAlertItem = z.object({
  level: z.enum(["critical", "warning", "info"]),
  message: z.string().min(1).max(300),
  createdAt: z.string().optional(),
})
const serverLoadHistoryPoint = z.object({
  time: z.string(),
  loadPerCore: finiteNumber.min(0),
})
const serverCpuPackage = z.object({
  name: z.string().min(1).max(60),
  /** How many `coreThreads` entries belong to this chip, in the same order. */
  coreCount: finiteNumber.int().positive().max(256),
  busyPercent: finiteNumber.min(0).max(100).optional(),
  temperatureC: finiteNumber.optional(),
  /** Memory attached to this chip. */
  memoryTotalGiB: finiteNumber.positive().optional(),
  memoryFreeGiB: finiteNumber.min(0).optional(),
})
const serverGpu = z.object({
  name: z.string().min(1).max(60),
  busyPercent: finiteNumber.min(0).max(100).optional(),
  temperatureC: finiteNumber.optional(),
  memoryUsedGiB: finiteNumber.min(0).optional(),
  memoryTotalGiB: finiteNumber.positive().optional(),
})
const serverGpuWork = z.object({
  title: z.string().max(60).optional(),
  totalCount: finiteNumber.int().positive().max(64),
  tasks: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        detail: z.string().max(160).optional(),
        /** GPUs in one run work together. Separate runs are separate jobs. */
        runs: z
          .array(
            z.object({
              gpus: z.array(serverGpu).min(1).max(64),
            }),
          )
          .min(1)
          .max(64),
      }),
    )
    .max(16),
  updatedAt: z.string().optional(),
  ageLabel: z.string().max(80).optional(),
})
const serverHost = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(120),
  group: z.string().min(1).max(120),
  groupSubtitle: z.string().max(160).optional(),
  presentation: z.enum(["card", "compact-row"]).optional(),
  os: z.string().max(120).optional(),
  cpuName: z.string().max(120).optional(),
  cores: finiteNumber.int().positive().max(1024).optional(),
  hasSmt: z.boolean().optional(),
  uptimeText: z.string().max(120).optional(),
  modeText: z.string().max(120).optional(),
  sourceLabel: z.string().max(160).optional(),
  updatedAt: z.string().optional(),
  ageLabel: z.string().max(80).optional(),
  isOffline: z.boolean().optional(),
  offlineLabel: z.string().max(60).optional(),
  isNotReporting: z.boolean().optional(),
  isPartialReporting: z.boolean().optional(),
  notReportingReason: z.string().max(400).optional(),
  isStaleMonitored: z.boolean().optional(),
  actionUrl: safeUrl.optional(),
  cpu: z
    .object({
      load1: finiteNumber.min(0).optional(),
      load5: finiteNumber.min(0).optional(),
      load15: finiteNumber.min(0).optional(),
      busyPercent: finiteNumber.min(0).max(100).optional(),
      coreThreads: z
        .array(serverCoreThread)
        .max(256)
        .optional(),
      isCoreMapSimulated: z.boolean().optional(),
      packages: z
        .array(serverCpuPackage)
        .max(16)
        .optional(),
      loadHistory: z
        .array(serverLoadHistoryPoint)
        .max(168)
        .optional(),
      loadHistoryLabel: z.string().max(160).optional(),
    })
    .optional(),
  memory: z
    .object({
      totalGiB: finiteNumber.positive().optional(),
      servicesGiB: finiteNumber.min(0).optional(),
      cacheGiB: finiteNumber.min(0).optional(),
      freeGiB: finiteNumber.min(0).optional(),
      usedPercentOnly: finiteNumber
        .min(0)
        .max(100)
        .optional(),
      swapUsedGiB: finiteNumber.min(0).optional(),
      label: z.string().max(80).optional(),
      updatedAt: z.string().optional(),
      ageLabel: z.string().max(80).optional(),
    })
    .optional(),
  pools: z.array(serverPool).max(64).optional(),
  poolsAgeLabel: z.string().max(80).optional(),
  diskPercent: finiteNumber.min(0).max(100).optional(),
  power: z
    .object({
      watts: finiteNumber.min(0).nullable().optional(),
      methodLabel: z.string().max(80).optional(),
      isEstimated: z.boolean().optional(),
      note: z.string().max(400).optional(),
      updatedAt: z.string().optional(),
      ageLabel: z.string().max(80).optional(),
    })
    .optional(),
  temperatureC: finiteNumber.optional(),
  temperatureAgeLabel: z.string().max(80).optional(),
  diskMaxTempC: finiteNumber.optional(),
  cpuTempWatchC: finiteNumber.optional(),
  cpuTempAttentionC: finiteNumber.optional(),
  alerts: z
    .object({
      critical: finiteNumber.int().min(0),
      warning: finiteNumber.int().min(0),
      info: finiteNumber.int().min(0),
      items: z.array(serverAlertItem).max(64).optional(),
      ageLabel: z.string().max(80).optional(),
    })
    .optional(),
  gpuWork: serverGpuWork.optional(),
  hasUnderVoltage: z.boolean().optional(),
  hasRecentThrottle: z.boolean().optional(),
  isOnBattery: z.boolean().optional(),
})
export const builtinContractSchemas = {
  "recipe.v1": z.union([
    recipeDisplaySchema,
    z.object({ recipe: recipeSchema }),
  ]),
  "ams.v1": z.object({ printers: z.array(spoolsPrinter) }),
  "cutters.v1": z.object({ cutters: z.array(cutter) }),
  "music-player.v1": musicPlayer,
  "announcements.v1": announcements,
  "camera-alert.v1": cameraAlert,
  "scoreboard.v1": scoreboard,
  "now-playing.v1": nowPlaying,
  "queue.v1": z.object({
    items: z.array(
      z.object({
        title: z.string(),
        artist: z.string(),
        artworkPath: safeUrl.optional(),
        durationSeconds: finiteNumber.optional(),
        isCurrent: z.boolean(),
      }),
    ),
  }),
  "printers.v1": z.object({ printers: z.array(printer) }),
  "rip-deck.v1": z.object({
    bays: z.array(ripBay),
    alerts: z.array(
      z.object({
        message: z.string(),
        confidence: z.string().optional(),
        driveIds: z.array(z.string()),
      }),
    ),
    isPresent: z.boolean(),
    activeCount: finiteNumber,
    loadedDiscCount: finiteNumber,
  }),
  "agenda.v1": z.object({
    events: z.array(
      z.object({
        startMs: finiteNumber,
        summary: z.string(),
        isAllDay: z.boolean(),
      }),
    ),
  }),
  "images.v1": z.object({
    images: z.array(
      z.object({
        id: z.string(),
        url: safeUrl,
        title: z.string().optional(),
        width: finiteNumber.optional(),
        height: finiteNumber.optional(),
        faces: z
          .array(
            z.object({
              x1: finiteNumber,
              y1: finiteNumber,
              x2: finiteNumber,
              y2: finiteNumber,
            }),
          )
          .optional(),
      }),
    ),
  }),
  "weather.v1": z.object({
    temperatureText: z.string(),
    conditionText: z.string(),
    condition: z.string().optional(),
    temperatureUnit: z.string().optional(),
    precipitationUnit: z.string().optional(),
    forecast: z
      .array(
        z.object({
          datetime: z.string(),
          temperature: finiteNumber,
          temperatureLow: finiteNumber.optional(),
          precipitationProbability: finiteNumber.optional(),
          precipitation: finiteNumber.optional(),
          condition: z.string().optional(),
        }),
      )
      .optional(),
  }),
  "queue-picker.v1": z.object({
    sessionId: z.string(),
    revision: z.string(),
    isActive: z.boolean(),
    expiresAt: finiteNumber,
    people: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        artworkPath: safeUrl.optional(),
      }),
    ),
    queues: z.array(
      z.object({
        id: z.string(),
        title: z.string(),
        artworkPath: safeUrl.optional(),
      }),
    ),
    message: z.string().optional(),
  }),
  "entities.v1": z.object({ entities: z.array(entity) }),
  "cameras.v1": z.object({
    cameras: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        url: safeUrl,
        snapshotUrl: safeUrl.optional(),
        /** Finished panel frames decoded once on the server, for image-stream panels. */
        framesUrl: safeUrl.optional(),
        isLive: z.boolean().optional(),
        format: z.enum(["hls", "mjpeg"]).optional(),
      }),
    ),
  }),
  "points.v1": z
    .object({
      name: z.string(),
      total: finiteNumber.optional(),
      pointsToday: finiteNumber.optional(),
      awarded: finiteNumber.optional(),
      message: z.string().optional(),
      expiresAt: z.string().optional(),
    })
    .refine(
      (value) =>
        value.total !== undefined ||
        value.pointsToday !== undefined,
      "A points result requires the account total or today's points.",
    ),
  "kids-points.v1": z.object({
    kids: z.array(kidPoints),
    lastScan: kidScan.optional(),
    timerScans: z.array(kidScan).optional(),
  }),
  "points-history.v1": z.object({
    version: z.literal(1),
    generatedAtMs: finiteNumber,
    range: z.object({
      fromDay: z.string(),
      toDay: z.string(),
      dayCount: finiteNumber.int().min(1).max(366),
      timezone: z.string(),
      isPartial: z.boolean(),
    }),
    source: z.object({
      name: z.enum(["influxdb", "sqlite"]),
      isFallback: z.boolean(),
      message: z.string().nullable(),
    }),
    children: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        color: z.string(),
        pointsToday: finiteNumber,
        goalToday: finiteNumber,
        lifetimeEarned: finiteNumber,
        spendable: finiteNumber,
        totals: z.object({
          net: finiteNumber,
          previousNet: finiteNumber,
          averagePerCalendarDay: finiteNumber,
          averagePerActiveDay: finiteNumber.nullable(),
          activeDays: finiteNumber,
          qualifyingDays: finiteNumber,
          bonusPercent: finiteNumber.nullable(),
          pointsToPenaltyRatio: finiteNumber.nullable(),
        }),
        days: z
          .array(
            z.object({
              day: z.string(),
              goal: finiteNumber,
              net: finiteNumber,
              chores: finiteNumber,
              bonus: finiteNumber,
              penalty: finiteNumber,
              reversals: finiteNumber,
              cumulative: finiteNumber,
              minutes: z.record(z.string(), finiteNumber),
            }),
          )
          .max(366),
        tasks: z.array(
          z.object({
            key: z.string(),
            name: z.string(),
            points: finiteNumber,
            minutes: finiteNumber,
            averageMinutesPerCalendarDay: finiteNumber,
            days: z
              .array(
                z.object({
                  day: z.string(),
                  points: finiteNumber,
                  minutes: finiteNumber,
                }),
              )
              .max(366),
          }),
        ),
      }),
    ),
  }),
  "ai-usage.v1": z.object({
    providers: z.array(usageProvider),
    fetchedAtMs: finiteNumber.optional(),
    isMock: z.boolean().optional(),
  }),
  "time.v1": z.object({ now: z.string() }),
  /**
   * A filament scale with a tag reader beside a fleet of printers. The scale
   * and the tag are live facts from the reader; the spools and the printers'
   * AMS trays are the dashboard's inventory, polled. A `tag.state` of `none`
   * means nothing is on the reader; `unknown` is a tag the inventory has never
   * seen, which is what the copy-to-tag action exists for.
   */
  "spools.v1": z.object({
    scale: z.object({
      grams: finiteNumber,
      isStable: z.boolean(),
      isOnline: z.boolean(),
      updatedAtMs: finiteNumber.optional(),
    }),
    tag: z.object({
      state: z.enum(["none", "matched", "unknown"]),
      uid: z.string().optional(),
      tagType: z.string().optional(),
      trayUuid: z.string().optional(),
      spoolId: z.string().optional(),
      updatedAtMs: finiteNumber.optional(),
    }),
    spools: z.array(spool),
    printers: z.array(spoolsPrinter),
  }),
  "servers.v1": z.object({
    updatedAt: z.string().optional(),
    hosts: z.array(serverHost).max(128),
  }),
} satisfies Record<string, z.ZodType>
/** Inferred consumer data for each built-in channel type. */
export type ContractData = {
  [ContractType in keyof typeof builtinContractSchemas]: z.infer<
    (typeof builtinContractSchemas)[ContractType]
  >
}
