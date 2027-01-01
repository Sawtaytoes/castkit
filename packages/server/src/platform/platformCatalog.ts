import {
  builtinContractSchemas,
  type ChannelDefinition,
  CONTRACT_TYPES,
  type ViewDefinition,
} from "@castkit/sdk/contracts"
import {
  type AdapterDefinition,
  type CastKitPlugin,
  type PluginManifest,
  SDK_API_VERSION,
  type SettingField,
  type ViewInput,
  type ViewSpec,
} from "@castkit/sdk/plugin"
import { createAiUsageSource } from "./sources/aiUsage.ts"
import { createBambuddySource } from "./sources/bambuddy.ts"
import { createCutteroSource } from "./sources/cuttero.ts"
import { createHomeAssistantSource } from "./sources/homeAssistant.ts"
import { createImmichSource } from "./sources/immich.ts"
import {
  createKidsPointsSource,
  DEFAULT_KIDS_POINTS_SCAN_TOPIC,
  DEFAULT_KIDS_POINTS_STATE_TOPIC,
} from "./sources/kidsPoints.ts"
import { createMealieSource } from "./sources/mealie.ts"
import { createMqttSource } from "./sources/mqtt.ts"
import { createMusicAssistantSource } from "./sources/musicAssistant.ts"
import {
  createPointsHistorySource,
  DEFAULT_POINTS_REPORT_REQUEST_TOPIC,
  DEFAULT_POINTS_REPORT_RESPONSE_TOPIC,
} from "./sources/pointsHistory.ts"
import { createRipDeckSource } from "./sources/ripDeck.ts"

const urlField: SettingField = {
  key: "url",
  label: "Service URL",
  type: "text",
  isRequired: true,
}
const pollingField: SettingField = {
  key: "pollSeconds",
  label: "Refresh interval (seconds)",
  type: "number",
  defaultValue: 5,
}
const mediaFields: SettingField[] = [
  {
    key: "mediaUrl",
    label: "Media base URL",
    type: "text",
    description:
      "Resolve relative image URLs against this service.",
  },
  {
    key: "mediaOrigins",
    label: "Additional media origins",
    type: "string-list",
    description:
      "Only these administrator-approved origins may supply images.",
  },
]
const entityField: SettingField = {
  key: "entityIds",
  discoveryKey: "entities",
  label: "Entities",
  type: "string-list",
  isRequired: true,
  description:
    "Select entities from source discovery or enter their entity IDs.",
}
const adapters: AdapterDefinition[] = [
  {
    id: "mealie",
    name: "Mealie",
    description:
      "Saved recipes and link imports for cooking sessions.",
    channelTypes: ["recipe.v1"],
    settings: [
      urlField,
      {
        key: "apiToken",
        label: "API token",
        type: "secret",
      },
    ],
    channelSettings: [
      { key: "slug", label: "Recipe slug", type: "text" },
    ],
    actions: [],
  },
  {
    id: "bambuddy",
    name: "Bambuddy",
    description:
      "Printer jobs, camera snapshots, print controls, and the SpoolBuddy filament scale with the spool inventory.",
    channelTypes: [
      "printers.v1",
      "queue.v1",
      "cameras.v1",
      "spools.v1",
      "ams.v1",
    ],
    settings: [
      urlField,
      { key: "apiKey", label: "API key", type: "secret" },
      {
        key: "cameraAccessCodes",
        label:
          "Printer camera access codes (JSON by printer ID)",
        type: "secret",
        description:
          'Optional. Enables direct H.264 video for configured printers. Example: {"1":"code"}.',
      },
      {
        key: "includeNamedCameras",
        label: "Include Hot Plate 3D named cameras",
        type: "boolean",
        defaultValue: false,
        description:
          "Add enabled extra camera views to camera channels. Requires a Hot Plate 3D source URL; printer status keeps its primary camera.",
      },
      pollingField,
    ],
    channelSettings: [
      {
        key: "printerIds",
        label: "Printers",
        type: "string-list",
        discoveryKey: "printers",
        description:
          "Leave empty to include every printer.",
      },
      {
        key: "includePrimaryCameras",
        label: "Include primary cameras",
        type: "boolean",
        defaultValue: true,
        description:
          "For Cameras channels. Turn off to show only additional named views alongside a Printer Status panel that already shows primary cameras.",
      },
    ],
    actions: [
      { id: "clear_plate", name: "Clear plate" },
      ...["pause", "resume", "stop"].map((id) => ({
        id,
        name: id,
        isConfirmationRequired: true,
      })),
      ...[
        "save_weight",
        "assign_slot",
        "copy_to_tag",
        "link_tag",
      ].map((id) => ({ id, name: id })),
    ],
  },
  {
    id: "mqtt",
    name: "MQTT",
    description:
      "Subscribe to named MQTT channels using the configured broker.",
    channelTypes: Array.from(CONTRACT_TYPES),
    settings: [
      {
        key: "topicPrefix",
        label: "Topic prefix",
        type: "text",
        defaultValue: "castkit/channels",
      },
      ...mediaFields,
    ],
    channelSettings: [
      {
        key: "topic",
        label: "Data topic",
        type: "text",
        description:
          "Defaults to <prefix>/<channel ID>/set.",
      },
      {
        key: "historyHours",
        label: "Record numeric history (hours)",
        type: "number",
        defaultValue: 0,
        description:
          "Records numeric and text state changes from now; at most 720 hours (30 days) and 2,000 samples per entity. Existing Home Assistant history is not imported.",
      },
      {
        key: "commandTopic",
        label: "Command topic",
        type: "text",
      },
      {
        key: "actions",
        label: "Allowed actions",
        type: "string-list",
      },
    ],
    actions: [],
  },
  {
    id: "home-assistant",
    name: "Home Assistant",
    description:
      "Discover entities, read selected states, and run allowed actions.",
    channelTypes: [
      "entities.v1",
      "now-playing.v1",
      "weather.v1",
      "agenda.v1",
      "cameras.v1",
      "images.v1",
    ],
    settings: [
      urlField,
      {
        key: "token",
        label: "Access token",
        type: "secret",
        isRequired: true,
      },
      pollingField,
    ],
    channelSettings: [
      { ...entityField, isRequired: false },
      {
        key: "cameraFormat",
        label: "Camera playback",
        type: "select",
        options: [
          { value: "still", label: "Still image" },
          {
            value: "hls",
            label: "Home Assistant live stream",
          },
        ],
        defaultValue: "still",
        description:
          "Use Home Assistant's HLS stream for selected camera entities on browser views.",
      },
      {
        key: "cameraIdAliases",
        label: "Camera ID aliases",
        type: "string-list",
        description:
          "Optional entity ID to matching printer ID, such as camera.printer=1.",
      },
      {
        key: "forecastType",
        label: "Forecast",
        type: "select",
        options: [
          { value: "none", label: "None" },
          { value: "hourly", label: "Hourly" },
          { value: "daily", label: "Daily" },
        ],
        defaultValue: "none",
      },
      {
        key: "entityListEntity",
        label:
          "Use an existing entity group or list helper",
        type: "text",
      },
      {
        key: "entityListAttribute",
        label: "List attribute",
        type: "text",
        defaultValue: "entity_id",
      },
      {
        key: "historyHours",
        label: "History window (hours)",
        type: "number",
        defaultValue: 0,
      },
      {
        key: "scriptFieldsJson",
        label: "Allowed script variables",
        type: "text",
        description:
          "JSON object mapping bound script IDs to allowed variable names.",
      },
    ],
    actions: [
      {
        id: "entity-action",
        name: "Run an entity action",
        isConfirmationRequired: true,
      },
    ],
  },
  {
    id: "immich",
    name: "Immich",
    description:
      "Select photos from albums, people, or a search.",
    channelTypes: ["images.v1"],
    settings: [
      urlField,
      {
        key: "apiKey",
        label: "API key",
        type: "secret",
        isRequired: true,
      },
      { ...pollingField, defaultValue: 3600 },
    ],
    channelSettings: [
      {
        key: "albumId",
        discoveryKey: "albums",
        label: "Album ID",
        type: "text",
      },
      {
        key: "personIds",
        discoveryKey: "people",
        label: "People IDs",
        type: "string-list",
      },
      {
        key: "peopleMinimum",
        label: "Minimum matching people",
        type: "number",
        defaultValue: 1,
      },
      { key: "query", label: "Photo search", type: "text" },
      {
        key: "assetLimit",
        label: "Photos in rotation",
        type: "number",
        defaultValue: 30,
      },
      {
        key: "recencyHalfLifeDays",
        label: "Recency half-life (days)",
        type: "number",
        defaultValue: 365,
      },
    ],
    actions: [],
  },
  {
    id: "rip-deck",
    name: "Rip Deck",
    description:
      "Monitor bays, disc jobs, poster art, and drive controls.",
    channelTypes: ["rip-deck.v1"],
    settings: [urlField, pollingField, ...mediaFields],
    channelSettings: [],
    actions: [
      "open_trays",
      "close_trays",
      "open_bay",
      "close_bay",
      "clear_loaded",
      "cancel",
      "keep_trying",
      "give_up",
      "clear_quarantine",
      "reset_bay",
      "retry_in_another_drive",
    ].map((id) => ({
      id,
      name: id.replaceAll("_", " "),
      isConfirmationRequired: true,
    })),
  },
  {
    id: "ai-usage",
    name: "AI Usage",
    description:
      "Remaining subscription usage for each AI provider. Credentials stay in AI Usage.",
    channelTypes: ["ai-usage.v1"],
    settings: [
      urlField,
      {
        ...pollingField,
        defaultValue: 300,
        description:
          "AI Usage refreshes its providers every five minutes, so a faster poll reads the same answer back.",
      },
    ],
    channelSettings: [
      {
        key: "providerIds",
        label: "Providers",
        type: "string-list",
        description:
          "Leave empty to include every provider.",
      },
    ],
    actions: [],
  },
  {
    id: "cuttero",
    name: "Cuttero",
    description:
      "Vinyl and paper cutters driven by a Cuttero server: whether each cutter is connected, the job it is working through, and its recent jobs. Read-only.",
    channelTypes: ["cutters.v1"],
    settings: [urlField, pollingField],
    channelSettings: [
      {
        key: "cutterIds",
        label: "Cutters",
        type: "string-list",
        discoveryKey: "cutters",
        description: "Leave empty to include every cutter.",
      },
    ],
    actions: [],
  },
  {
    id: "music-assistant",
    name: "Music Assistant",
    description:
      "A Music Assistant player and its queue, with the current track's waveform and lyrics, transport and volume controls, and speaker sync.",
    channelTypes: ["music-player.v1"],
    settings: [
      urlField,
      {
        key: "token",
        label: "Long-lived token",
        type: "secret",
        isRequired: true,
        description:
          "Create one in Music Assistant under Settings → Profile → Long-lived tokens.",
      },
    ],
    channelSettings: [
      {
        key: "playerIds",
        label: "Players",
        type: "string-list",
        discoveryKey: "players",
        isRequired: true,
        description:
          "In priority order. The view shows the first one that is playing; a person can pick another from the view.",
      },
    ],
    actions: [
      { id: "play_pause", name: "Play or pause" },
      { id: "next", name: "Next track" },
      { id: "previous", name: "Previous track" },
      { id: "seek", name: "Seek" },
      { id: "play_item", name: "Play a queued track" },
      { id: "set_volume", name: "Set volume" },
      { id: "shuffle", name: "Shuffle" },
      { id: "repeat", name: "Repeat" },
      { id: "favorite", name: "Favorite" },
      { id: "set_member", name: "Sync a speaker" },
      { id: "select_player", name: "Choose the player" },
    ],
  },
  {
    id: "points-history",
    name: "Tally Marks History",
    description:
      "Historical points and task time calculated by the points service, available over MQTT.",
    channelTypes: ["points-history.v1"],
    settings: [
      {
        key: "requestTopic",
        label: "Report request topic",
        type: "text",
        defaultValue: DEFAULT_POINTS_REPORT_REQUEST_TOPIC,
      },
      {
        key: "responseTopic",
        label: "Report response topic",
        type: "text",
        defaultValue: DEFAULT_POINTS_REPORT_RESPONSE_TOPIC,
      },
      {
        key: "stateTopic",
        label: "Child state topic",
        type: "text",
        defaultValue: "points/state/+",
      },
      {
        key: "ledgerTopic",
        label: "Ledger change topic",
        type: "text",
        defaultValue: "points/ledger",
      },
      {
        key: "goalTopic",
        label: "Goal response topic",
        type: "text",
        defaultValue: "tally-marks/resp/daily-goal",
      },
    ],
    channelSettings: [
      {
        key: "days",
        label: "Calendar days",
        type: "number",
        defaultValue: 7,
        description:
          "Rolling history through today, from 1 to 366 days.",
      },
      {
        key: "kidIds",
        label: "Children",
        type: "string-list",
        description: "Leave empty to include every child.",
      },
    ],
    actions: [],
  },
  {
    id: "kids-points",
    name: "Tally Marks",
    description:
      "Each child's points today and every card scan, read from a points service over MQTT. CastKit never awards points.",
    channelTypes: ["kids-points.v1"],
    settings: [
      {
        key: "stateTopic",
        label: "Child state topic",
        type: "text",
        defaultValue: DEFAULT_KIDS_POINTS_STATE_TOPIC,
        description:
          "One retained document per child. Use + for the child's ID.",
      },
      {
        key: "scanTopic",
        label: "Scan result topic",
        type: "text",
        defaultValue: DEFAULT_KIDS_POINTS_SCAN_TOPIC,
      },
    ],
    channelSettings: [
      {
        key: "kidIds",
        label: "Children",
        type: "string-list",
        discoveryKey: "kids",
        description: "Leave empty to include every child.",
      },
      {
        key: "readers",
        label: "Card readers",
        type: "string-list",
        discoveryKey: "readers",
        description:
          "Show scans from these readers only. Leave empty to show a scan from any reader. A reader appears here after its first scan.",
      },
      {
        key: "timerReaders",
        label: "Timer card readers",
        type: "string-list",
        discoveryKey: "readers",
        description:
          "Show running activities started at these readers. Totals remain visible for every selected child. Leave empty to include timers from every reader.",
      },
    ],
    actions: [],
  },
  {
    id: "clock",
    name: "Clock",
    description:
      "CastKit's own clock. No external service is required.",
    channelTypes: ["time.v1"],
    settings: [],
    channelSettings: [],
    actions: [],
  },
]
const view = ({
  id,
  name,
  type,
  description = name,
}: {
  id: string
  name: string
  type?: string
  description?: string
}): ViewSpec => ({
  id,
  name,
  description,
  inputs: type
    ? [
        {
          key: "data",
          label: "Data",
          type,
          isRequired: true,
        },
      ]
    : [],
  settings: [],
  renderers: ["browser", "image"],
})
/** The current conditions a clock-bearing view shows beside the time. */
const optionalWeatherInput: ViewInput = {
  key: "weather",
  label: "Weather",
  type: "weather.v1",
  isRequired: false,
}
const imageSettings: SettingField[] = [
  {
    key: "fit",
    label: "Image fit",
    type: "select",
    defaultValue: "contain",
    options: [
      { value: "contain", label: "Fit whole image" },
      { value: "cover", label: "Fill view" },
    ],
  },
  {
    key: "intervalSeconds",
    label: "Photo interval (seconds)",
    type: "number",
    defaultValue: 60,
  },
  {
    key: "hasCaption",
    label: "Show captions",
    type: "boolean",
    defaultValue: false,
  },
]
const viewSpecs: ViewSpec[] = [
  {
    id: "recipe",
    name: "Recipe",
    description:
      "Static recipe pages, advanced explicitly from a phone or automation.",
    inputs: [
      {
        key: "data",
        label: "Recipe",
        type: "recipe.v1",
        isRequired: true,
      },
    ],
    settings: [],
    renderers: ["browser", "image"],
    minimumRepaint: "super-slow",
  },
  {
    ...view({
      id: "text",
      name: "Text",
      description: "Static instructions or a note.",
    }),
    inputs: [
      {
        key: "conditions",
        label: "Visibility state",
        type: "entities.v1",
        isRequired: false,
      },
    ],
    settings: [
      { key: "title", label: "Title", type: "text" },
      { key: "content", label: "Content", type: "text" },
      {
        key: "visibleWhenJson",
        label: "Visibility conditions",
        type: "text",
      },
    ],
  },
  view({
    id: "now-playing",
    name: "Now Playing",
    type: "now-playing.v1",
  }),
  view({ id: "queue", name: "Queue", type: "queue.v1" }),
  view({
    id: "queue-picker",
    name: "Queue chooser",
    type: "queue-picker.v1",
    description:
      "Choose a queue for the scanned people. The source owns matching and the idle deadline.",
  }),
  view({
    id: "print-queue",
    name: "Print Queue",
    type: "queue.v1",
  }),
  view({ id: "clock", name: "Clock" }),
  {
    ...view({ id: "ambient", name: "Ambient clock" }),
    inputs: [optionalWeatherInput],
  },
  view({
    id: "weather",
    name: "Weather",
    type: "weather.v1",
  }),
  {
    ...view({
      id: "idle-dashboard",
      name: "Idle dashboard",
      description:
        "A large clock beside today's agenda, with household points along the bottom.",
    }),
    renderers: ["browser"],
    minimumRepaint: "fast",
    inputs: [
      {
        key: "data",
        label: "Agenda",
        type: "agenda.v1",
        isRequired: false,
      },
      optionalWeatherInput,
      {
        key: "points",
        label: "Points",
        type: "kids-points.v1",
        isRequired: false,
      },
      {
        key: "music",
        label: "Music player",
        type: "music-player.v1",
        isRequired: false,
      },
    ],
    settings: [
      {
        key: "timeZone",
        label: "Time zone",
        type: "text",
        description:
          "IANA time zone, such as America/Chicago. Leave empty for the display's local time.",
      },
      {
        key: "hour12",
        label: "12-hour clock",
        type: "boolean",
        defaultValue: true,
      },
      {
        key: "trackFocusSeconds",
        label: "New track focus (seconds, optional music)",
        type: "number",
        defaultValue: 4,
      },
    ],
  },
  {
    ...view({ id: "calendar", name: "Agenda" }),
    inputs: [
      {
        key: "data",
        label: "Data",
        type: "agenda.v1",
        isRequired: true,
      },
      optionalWeatherInput,
    ],
  },
  {
    ...view({
      id: "photo-frame",
      name: "Photos",
      type: "images.v1",
    }),
    settings: imageSettings,
  },
  view({
    id: "printer-status",
    name: "Printer Status",
    type: "printers.v1",
  }),
  {
    ...view({
      id: "ams",
      name: "AMS Filaments",
      type: "ams.v1",
      description:
        "Every printer’s loaded filaments, AMS temperature, humidity, and calibration.",
    }),
    renderers: ["browser"],
    minimumRepaint: "fast",
    settings: [
      {
        key: "layout",
        label: "Layout",
        type: "select",
        defaultValue: "cards",
        options: [
          { value: "cards", label: "Slot cards" },
          { value: "rows", label: "Spool rows" },
        ],
      },
    ],
  },
  {
    ...view({
      id: "filament-spool-scale",
      name: "Filament Spool Scale",
      type: "spools.v1",
    }),
    renderers: ["browser"],
    minimumRepaint: "fast",
  },
  {
    ...view({
      id: "cutter-status",
      name: "Cutter Status",
      type: "cutters.v1",
      description:
        "Each cutter's connection, the job it is cutting with an estimated finish, its cut lines, and its recent jobs.",
    }),
    minimumRepaint: "fast",
  },
  {
    ...view({
      id: "music-player",
      name: "Music Player",
      type: "music-player.v1",
      description:
        "A full music player: artwork, a waveform seek bar, transport and volume, the played, current and upcoming queue, and synced lyrics.",
    }),
    renderers: ["browser"],
    minimumRepaint: "instant",
    actions: [
      "play_pause",
      "next",
      "previous",
      "seek",
      "play_item",
      "set_volume",
      "shuffle",
      "repeat",
      "favorite",
      "set_member",
      "select_player",
    ].map((id) => ({ id, name: id.replaceAll("_", " ") })),
    settings: [
      {
        key: "presentation",
        label: "Presentation",
        type: "select",
        defaultValue: "full",
        options: [
          { value: "full", label: "Full player" },
          {
            value: "compact",
            label: "Compact · tap for player and queue",
          },
        ],
      },
      {
        key: "layout",
        label: "Layout",
        type: "select",
        defaultValue: "side-by-side",
        options: [
          {
            value: "side-by-side",
            label: "Side by side (player beside the queue)",
          },
          {
            value: "wide-waveform",
            label: "Wide waveform (queue below)",
          },
        ],
      },
      {
        key: "isLyricsTabVisible",
        label: "Offer a Lyrics tab",
        type: "boolean",
        defaultValue: true,
      },
      {
        key: "playedRowCount",
        label: "Played tracks to show",
        type: "number",
        defaultValue: 2,
      },
      {
        key: "trackFocusSeconds",
        label: "New track focus (seconds, compact view)",
        type: "number",
        defaultValue: 4,
      },
    ],
  },
  {
    ...view({
      id: "announcements",
      name: "Announcements",
      type: "announcements.v1",
      description:
        "Temporarily brings spoken or visual announcement text into fullscreen focus without shifting overview panels.",
    }),
    renderers: ["browser"],
    minimumRepaint: "instant",
    settings: [
      {
        key: "focusSeconds",
        label: "Announcement focus (seconds)",
        type: "number",
        defaultValue: 8,
        description:
          "Seconds to hold an incoming announcement in fullscreen focus. Set to 0 to disable.",
      },
      {
        key: "targets",
        label: "Target filter (optional)",
        type: "text",
        description:
          "Comma-separated speaker or room names/IDs to show; leave empty to show all announcements.",
      },
    ],
  },
  {
    ...view({ id: "touch-test", name: "Touch Test" }),
    renderers: ["browser"],
    minimumRepaint: "fast",
  },
  {
    ...view({ id: "display-test", name: "Display Test" }),
    description:
      "Full black, white, gray and color patterns for checking a display's black level and uniformity. Does not change backlight brightness.",
    renderers: ["browser"],
    minimumRepaint: "fast",
  },
  view({
    id: "rip-deck",
    name: "Rip Deck",
    type: "rip-deck.v1",
  }),
  {
    ...view({
      id: "points",
      name: "Points",
      type: "points.v1",
    }),
    minimumRepaint: "fast",
  },
  {
    ...view({
      id: "points-history",
      name: "Tally Marks History",
      type: "points-history.v1",
      description:
        "Points, daily goals, cumulative earnings, and task time from the same reports as the points app.",
    }),
    settings: [
      {
        key: "metric",
        label: "Show",
        type: "select",
        defaultValue: "daily",
        options: [
          {
            value: "daily",
            label: "Daily points and goal",
          },
          {
            value: "cumulative",
            label: "Cumulative points",
          },
          { value: "task-points", label: "Points by task" },
          { value: "minutes", label: "Task time" },
        ],
      },
      {
        key: "kidId",
        label: "Child ID",
        type: "text",
        description:
          "Leave empty to compare every child; select a child for the goal or task details.",
      },
      {
        key: "taskKey",
        label: "Task key",
        type: "text",
        description: "Optional: select one timed task.",
      },
    ],
  },
  {
    ...view({
      id: "kids-points",
      name: "Tally Marks",
      type: "kids-points.v1",
      description:
        "Each child's points today against the goal. A card scan puts that child first; a larger panel keeps every child on the board.",
    }),
    settings: [
      {
        key: "isAllChildrenVisible",
        label: "Keep the board visible during scans",
        type: "boolean",
        defaultValue: false,
        description:
          "Use compact rows on smaller panels instead of focusing on one child. Keep totals, scan feedback and simultaneous running activities together.",
      },
      {
        key: "isTotalsOnly",
        label: "Show only stacked totals",
        type: "boolean",
        defaultValue: false,
        description:
          "Keep every selected child visible during scans, without goal bars or identity stripes.",
      },
      {
        key: "isPersistentSummary",
        label: "Keep points visible in activity overviews",
        type: "boolean",
        defaultValue: false,
        description:
          "Keep totals visible while idle. In combined layouts, active printers and disc rips get the main area; initials and points share a compact strip, with extra room for running activities.",
      },
      {
        key: "nameStyle",
        label: "Child labels",
        type: "select",
        defaultValue: "full",
        options: [
          { value: "full", label: "Full names" },
          { value: "initial", label: "First initial" },
        ],
        description: "Used by the stacked totals board.",
      },
      {
        key: "scanSeconds",
        label: "Show a scan for (seconds)",
        type: "number",
        defaultValue: 15,
        description:
          "A panel that repaints slower than this shows the last card instead.",
      },
    ],
  },
  {
    ...view({
      id: "ai-usage",
      name: "AI Usage",
      type: "ai-usage.v1",
    }),
    settings: [
      {
        key: "alertPercent",
        label: "Shorter limit alert (percent used)",
        type: "number",
        defaultValue: 80,
      },
    ],
  },
  {
    ...view({
      id: "gpu-work",
      name: "GPU work",
      type: "servers.v1",
    }),
    renderers: ["browser"],
  },
  {
    ...view({
      id: "servers",
      name: "Servers",
      type: "servers.v1",
    }),
    renderers: ["browser"],
    settings: [
      {
        key: "presentation",
        label: "Presentation",
        type: "select",
        defaultValue: "overview",
        options: [
          {
            value: "overview",
            label: "Grouped cards with focus view",
          },
          {
            value: "alerts",
            label: "Compact attention alerts",
          },
        ],
      },
      {
        key: "isWatchIncludedInAlerts",
        label: "Include Watch items when room permits",
        type: "boolean",
        defaultValue: true,
        description:
          "Compact alerts only appear while an Attention item is active, and can list Watch items below them.",
      },
      {
        key: "loadWatchPerCore",
        label: "CPU Watch threshold (15-min load per core)",
        type: "number",
        defaultValue: 1,
      },
      {
        key: "loadAttentionPerThread",
        label:
          "CPU Attention threshold (15-min load per thread)",
        type: "number",
        defaultValue: 1,
      },
      {
        key: "storageWatchPercent",
        label: "Storage Watch threshold (percent full)",
        type: "number",
        defaultValue: 90,
      },
      {
        key: "storageAttentionPercent",
        label: "Storage Attention threshold (percent full)",
        type: "number",
        defaultValue: 95,
      },
      {
        key: "memoryWatchPercent",
        label: "Service memory Watch threshold (percent)",
        type: "number",
        defaultValue: 85,
      },
      {
        key: "memoryAttentionPercent",
        label:
          "Service memory Attention threshold (percent)",
        type: "number",
        defaultValue: 95,
      },
      {
        key: "cpuTempWatchC",
        label: "CPU temperature Watch (°C)",
        type: "number",
        defaultValue: 85,
      },
      {
        key: "cpuTempAttentionC",
        label: "CPU temperature Attention (°C)",
        type: "number",
        defaultValue: 90,
      },
      {
        key: "diskTempWatchC",
        label: "Disk temperature Watch (°C)",
        type: "number",
        defaultValue: 50,
      },
      {
        key: "diskTempAttentionC",
        label: "Disk temperature Attention (°C)",
        type: "number",
        defaultValue: 55,
      },
      {
        key: "staleWatchMinutes",
        label: "Stale reading Watch (minutes)",
        type: "number",
        defaultValue: 10,
      },
      {
        key: "staleAttentionMinutes",
        label: "Stale reading Attention (minutes)",
        type: "number",
        defaultValue: 30,
      },
      {
        key: "threadBusyThresholdPercent",
        label: "Busy thread cutoff (percent)",
        type: "number",
        defaultValue: 50,
      },
    ],
  },
  view({
    id: "entities",
    name: "Entity controls",
    type: "entities.v1",
  }),
  {
    ...view({
      id: "cameras",
      name: "Cameras",
      type: "cameras.v1",
    }),
    renderers: ["browser"],
    minimumRepaint: "fast",
  },
  {
    ...view({
      id: "camera-alert",
      name: "Camera Alert",
      type: "cameras.v1",
    }),
    minimumRepaint: "fast",
    inputs: [
      {
        key: "data",
        label: "Camera",
        type: "cameras.v1",
        isRequired: true,
      },
      {
        key: "snapshots",
        label: "Snapshot camera (optional)",
        type: "cameras.v1",
        isRequired: false,
      },
      {
        key: "alert",
        label: "Alert trigger (optional)",
        type: "camera-alert.v1",
        isRequired: false,
      },
    ],
    settings: [
      {
        key: "label",
        label: "Camera label",
        type: "text",
        defaultValue: "Camera",
      },
      {
        key: "snapshotIntervalSeconds",
        label: "Snapshot interval (seconds)",
        type: "number",
        defaultValue: 1,
        description:
          "Fast and image-delivered displays use fresh snapshots. Requests never overlap; slower acquisition reduces the delivered rate. Minimum one second.",
      },
    ],
  },
  {
    ...view({
      id: "timers",
      name: "Timers",
      type: "entities.v1",
    }),
    settings: [
      {
        key: "presentation",
        label: "Presentation",
        type: "text",
        description:
          "Use priority for automatic room countdowns; empty preserves the existing timer controls.",
      },
      {
        key: "room",
        label: "Room",
        type: "text",
        description:
          "Match the source timer room value. Empty shows all rooms.",
      },
      {
        key: "additionalRooms",
        label: "Shared timer rooms",
        type: "text",
        description:
          "Additional comma-separated room values to include, such as a whole-home target.",
      },
      {
        key: "automaticDeviceIds",
        label: "Automatic displays",
        type: "text",
        description:
          "Comma-separated display IDs, or all for every full-color display. Active room timers appear automatically on instant and fast displays, below urgent overrides.",
      },
      {
        key: "isActiveOnly",
        label: "Active timers only",
        type: "boolean",
        defaultValue: true,
      },

      {
        key: "createScriptId",
        label: "Create timer script",
        type: "text",
      },
      {
        key: "announceScriptId",
        label: "Announce timer script",
        type: "text",
      },
    ],
  },
  {
    ...view({
      id: "scoreboard",
      name: "Scoreboard",
      type: "scoreboard.v1",
      description:
        "The score of the game that people play now, with the order of a race and notices.",
    }),
    settings: [
      {
        key: "automaticDeviceIds",
        label: "Automatic displays",
        type: "text",
        description:
          "Comma-separated display IDs, or all for every full-color display. A game that is played appears automatically on instant and fast displays, below room timers, recipes, and temporary views. It never turns a display on.",
      },
    ],
  },
  view({
    id: "map",
    name: "Locations",
    type: "entities.v1",
  }),
  view({
    id: "charts",
    name: "History charts",
    type: "entities.v1",
  }),
]
const clockSettings: SettingField[] = [
  {
    key: "hour12",
    label: "Use 12-hour time",
    type: "boolean",
    defaultValue: true,
  },
  { key: "locale", label: "Locale", type: "text" },
]
const entitySettings: SettingField[] = [
  {
    key: "relatedEntitiesJson",
    label: "Individual controls",
    type: "text",
    description:
      "JSON mapping group entity IDs to bound child entity IDs. Children retain their own permission and visibility gates.",
  },
  {
    key: "actionVisibilityJson",
    label: "Visibility by action",
    type: "text",
    description:
      "JSON conditions keyed by entity and action.",
  },
  {
    key: "attributeFieldsJson",
    label: "Attribute fields",
    type: "text",
    description:
      "JSON list of entityId, attribute, label, and optional time/text/report format.",
  },
  {
    key: "entityVisibilityJson",
    label: "Visibility by entity",
    type: "text",
    description:
      "JSON object mapping entity IDs to visibility conditions.",
  },
  {
    key: "labelsFromEntitiesJson",
    label: "Labels from entities",
    type: "text",
    description:
      "JSON object mapping entity IDs to label-provider entity IDs.",
  },
  {
    key: "entityIds",
    label: "Displayed entities",
    type: "string-list",
  },
  {
    key: "aliasesJson",
    label: "Entity labels",
    type: "text",
    description:
      "JSON object mapping entity IDs to display labels.",
  },
  {
    key: "visibleWhenJson",
    label: "Visibility conditions",
    type: "text",
    description:
      "JSON condition or list of conditions against bound entity states.",
  },
  {
    key: "actionButtonsJson",
    label: "Action buttons",
    type: "text",
    description:
      "JSON list of named actions with bound entity IDs, payloads, and optional visibility conditions.",
  },
]
viewSpecs.forEach((spec) => {
  spec.settings = spec.settings.concat([
    {
      key: "homeGroupSpan",
      label: "Group width",
      type: "select",
      defaultValue: "auto",
      options: [
        { value: "auto", label: "One column" },
        { value: "full", label: "Full width" },
      ],
    },
    {
      key: "homeGroup",
      label: "Dashboard group",
      type: "text",
      description:
        "Panels with the same group share a content-sized dashboard card.",
    },
    {
      key: "homeGroupTitle",
      label: "Dashboard group title",
      type: "text",
    },
    {
      key: "homeAccent",
      label: "Group color",
      type: "select",
      options: [
        "blue",
        "green",
        "amber",
        "purple",
        "rose",
        "cyan",
      ].map((value) => ({ value, label: value })),
    },
  ])
  if (["entities", "charts", "map"].includes(spec.id))
    spec.settings = spec.settings.concat([
      {
        key: "presentation",
        label: "Presentation",
        type: "select",
        defaultValue: "standard",
        options: [
          { value: "standard", label: "Standard" },
          { value: "home", label: "Home dashboard" },
        ],
      },
    ])
  if (spec.id === "cameras")
    spec.settings = spec.settings.concat([
      {
        key: "aliasesJson",
        label: "Camera labels",
        type: "text",
        description:
          "JSON object mapping camera IDs to short display labels.",
      },
    ])

  if (["clock", "ambient"].includes(spec.id)) {
    spec.settings = spec.settings.concat(clockSettings)
    spec.valueLifetimeMilliseconds = 60000
  }
  if (spec.id === "weather")
    spec.settings = spec.settings.concat([
      {
        key: "forecastType",
        label: "Forecast labels",
        type: "select",
        defaultValue: "hourly",
        options: [
          { value: "hourly", label: "Hourly" },
          { value: "daily", label: "Daily" },
        ],
      },
    ])
  if (spec.id === "now-playing") {
    spec.valueLifetimeMilliseconds = 180000
  }
  if (spec.id === "printer-status") {
    spec.minimumRepaint = "fast"
    spec.inputs.push({
      key: "cameras",
      label: "Cameras",
      type: "cameras.v1",
      isRequired: false,
    })
    spec.settings = spec.settings.concat([
      {
        key: "isPrinterSelectionEnabled",
        label: "Choose printers for this view",
        type: "boolean",
        defaultValue: false,
      },
      {
        key: "printerIds",
        label: "Printers",
        type: "string-list",
        discoveryKey: "printers",
        description:
          "Only applies when choosing printers is enabled. An empty selection shows none.",
      },
      {
        key: "isCompactControls",
        label: "Use compact icon controls beside progress",
        type: "boolean",
        defaultValue: true,
      },
      {
        key: "isCompactFacts",
        label: "Use a compact printer facts row",
        type: "boolean",
        defaultValue: false,
      },
      {
        key: "isFilamentVisible",
        label: "Show active filament",
        type: "boolean",
        defaultValue: true,
        description:
          "Turn off in camera-focused views to leave more room for the print.",
      },
      {
        key: "isCameraVisible",
        label: "Show printer cameras",
        type: "boolean",
        defaultValue: true,
        description:
          "Shown on browser screens; touch displays can disable cameras.",
      },
    ])
  }
  if (spec.id === "rip-deck") {
    spec.minimumRepaint = "fast"
    spec.settings = spec.settings.concat([
      {
        key: "isBaySelectionEnabled",
        label: "Choose bays for this view",
        type: "boolean",
        defaultValue: false,
      },
      {
        key: "bayIds",
        label: "Bays",
        type: "string-list",
        discoveryKey: "bays",
      },
      {
        key: "presentation",
        label: "Presentation",
        type: "select",
        defaultValue: "rows",
        options: [
          { value: "rows", label: "Compact rows" },
          { value: "posters", label: "Poster cards" },
        ],
      },
    ])
  }
  if (spec.id === "ai-usage") {
    spec.settings = spec.settings.concat([
      {
        key: "isProviderSelectionEnabled",
        label: "Choose accounts for this view",
        type: "boolean",
        defaultValue: false,
      },
      {
        key: "providerIds",
        label: "AI accounts",
        type: "string-list",
        discoveryKey: "providers",
      },
      {
        key: "isWindowSelectionEnabled",
        label: "Choose usage windows for this view",
        type: "boolean",
        defaultValue: false,
      },
      {
        key: "windowIds",
        label: "Usage windows",
        type: "string-list",
        discoveryKey: "windows",
      },
      {
        key: "isPositiveUsageOnly",
        label: "Show only usage above zero",
        type: "boolean",
        defaultValue: false,
      },
      {
        key: "isAlertReplacementEnabled",
        label:
          "Replace weekly usage with a shorter limit above the alert threshold",
        type: "boolean",
        defaultValue: false,
      },
    ])
  }
  if (
    ["entities", "timers", "map", "charts"].includes(
      spec.id,
    )
  ) {
    spec.settings = spec.settings.concat(entitySettings)
  }
  if (spec.id === "charts") {
    spec.settings = spec.settings.concat([
      {
        key: "isCompactHistory",
        label: "Compact trend charts",
        type: "boolean",
        defaultValue: false,
        description:
          "Keep a visible trend below each value. Open detailed history on interactive displays.",
      },
      {
        key: "aggregation",
        label: "Aggregation",
        type: "select",
        defaultValue: "none",
        options: [
          { value: "none", label: "Every sample" },
          { value: "daily-mean", label: "Daily mean" },
        ],
      },
      {
        key: "chartType",
        label: "Chart type",
        type: "select",
        defaultValue: "line",
        options: [
          { value: "line", label: "Line" },
          { value: "bar", label: "Bar" },
        ],
      },
    ])
  }
  if (spec.id === "timers") {
    spec.settings = spec.settings.concat([
      {
        key: "hasHelperControls",
        label: "Show timer helper controls",
        type: "boolean",
        defaultValue: false,
      },
      {
        key: "createNameField",
        label: "Timer name variable",
        type: "text",
        defaultValue: "name",
      },
      {
        key: "createDurationField",
        label: "Timer duration variable",
        type: "text",
        defaultValue: "duration",
      },
      {
        key: "announceMessageField",
        label: "Announcement variable",
        type: "text",
        defaultValue: "message",
      },
    ])
  }
  spec.settings = spec.settings.concat([
    {
      key: "priority",
      label: "Composition priority",
      type: "number",
      defaultValue:
        spec.id === "printer-status"
          ? 3
          : spec.id === "rip-deck"
            ? 2
            : 1,
      description:
        "Higher values receive useful space first in Automatic layouts. Required content still has to fit.",
    },
  ])
})
const sourceFactories: NonNullable<
  CastKitPlugin["adapters"]
> = {
  mealie: createMealieSource,
  mqtt: createMqttSource,
  bambuddy: createBambuddySource,
  "home-assistant": createHomeAssistantSource,
  immich: createImmichSource,
  "rip-deck": createRipDeckSource,
  "ai-usage": createAiUsageSource,
  cuttero: createCutteroSource,
  "music-assistant": createMusicAssistantSource,
  "kids-points": createKidsPointsSource,
  "points-history": createPointsHistorySource,
  clock: (context) => {
    const publish = () =>
      context.channels.forEach((channel) => {
        context.publish({
          channelId: channel.id,
          data: { now: new Date().toISOString() },
        })
      })
    const timer = setInterval(publish, 1000)
    timer.unref()
    return {
      start: publish,
      dispose: () => clearInterval(timer),
    }
  },
}
const viewGroups = [
  { id: "recipes", name: "Recipes", specs: ["recipe"] },
  {
    id: "clock-weather",
    name: "Clock and weather",
    specs: [
      "clock",
      "ambient",
      "weather",
      "idle-dashboard",
    ],
  },
  { id: "agenda", name: "Agenda", specs: ["calendar"] },
  { id: "photos", name: "Photos", specs: ["photo-frame"] },
  {
    id: "media",
    name: "Media playback",
    specs: [
      "now-playing",
      "queue",
      "music-player",
      "queue-picker",
    ],
  },
  {
    id: "printers",
    name: "3D printers",
    specs: [
      "printer-status",
      "print-queue",
      "filament-spool-scale",
      "ams",
    ],
  },
  {
    id: "cutters",
    name: "Vinyl and paper cutters",
    specs: ["cutter-status"],
  },
  {
    id: "touch",
    name: "Touch diagnostics",
    specs: ["touch-test"],
  },
  {
    id: "display-test",
    name: "Display diagnostics",
    specs: ["display-test"],
  },
  { id: "rip-deck", name: "Rip Deck", specs: ["rip-deck"] },
  {
    id: "points",
    name: "Points",
    specs: ["kids-points", "points", "points-history"],
  },
  {
    id: "ai-usage",
    name: "AI usage",
    specs: ["ai-usage"],
  },
  {
    id: "servers",
    name: "Servers",
    specs: ["servers", "gpu-work"],
  },
  {
    id: "home-controls",
    name: "Home controls and history",
    specs: [
      "entities",
      "timers",
      "announcements",
      "map",
      "charts",
    ],
  },
  {
    id: "scoreboard",
    name: "Scoreboard",
    specs: ["scoreboard"],
  },
  {
    id: "cameras",
    name: "Cameras",
    specs: ["cameras", "camera-alert"],
  },
  {
    id: "text",
    name: "Text and instructions",
    specs: ["text"],
  },
]
const presetsByGroup: Record<
  string,
  NonNullable<PluginManifest["presets"]>
> = {
  agenda: [
    {
      id: "agenda-photos",
      name: "Agenda and photos",
      description: "Agenda beside a photo rotation.",
      layout: "split",
      panels: [
        { id: "agenda", specId: "calendar" },
        { id: "photos", specId: "photo-frame" },
      ],
    },
  ],
  servers: [
    {
      id: "servers-overview",
      name: "Servers overview",
      description:
        "Grouped host cards with two-row physical and SMT core strips and an in-place focus view.",
      layout: "single",
      panels: [
        {
          id: "servers",
          specId: "servers",
          settings: {
            presentation: "overview",
          },
        },
      ],
    },
  ],
  "rip-deck": [
    {
      id: "working",
      name: "Combined kiosk",
      description:
        "Prioritize printer cameras, with active disc jobs and AI usage fitted around them.",
      layout: "adaptive",
      isActiveOnly: true,
      panels: [
        {
          id: "printers",
          specId: "printer-status",
          settings: {
            title: "",
            isCompactControls: true,
            isCompactFacts: true,
          },
        },
        {
          id: "rips",
          specId: "rip-deck",
          settings: {
            title: "Rip Deck",
            presentation: "posters",
          },
        },
        {
          id: "ai",
          specId: "ai-usage",
          settings: {
            title: "",
            isPositiveUsageOnly: true,
            isAlertReplacementEnabled: true,
            alertPercent: 80,
          },
        },
      ],
    },
    {
      id: "rip-deck-printers",
      name: "Rip Deck and printers",
      description: "Disc jobs beside active 3D prints.",
      layout: "split",
      panels: [
        { id: "rips", specId: "rip-deck" },
        { id: "printers", specId: "printer-status" },
      ],
    },
  ],
}
/** Bundled capabilities use the same independent plugin boundaries as installed packages. */
const builtinPlugins: CastKitPlugin[] = [
  ...adapters.map((adapter) => ({
    manifest: {
      id: `castkit.source.${adapter.id}`,
      name: `${adapter.name} source`,
      version: "0.1.0",
      apiVersion: SDK_API_VERSION,
      adapters: [adapter],
      viewSpecs: [],
    },
    adapters: Object.fromEntries(
      Object.entries(sourceFactories).filter(
        ([id]) => id === adapter.id,
      ),
    ),
  })),
  ...viewGroups.map((group) => ({
    manifest: {
      id: `castkit.views.${group.id}`,
      name: group.name,
      version: "0.1.0",
      apiVersion: SDK_API_VERSION,
      adapters: [],
      viewSpecs: viewSpecs.filter((spec) =>
        group.specs.includes(spec.id),
      ),
      ...(presetsByGroup[group.id]
        ? { presets: presetsByGroup[group.id] }
        : {}),
    },
  })),
]
/** Validate installed extension metadata before executing any source factories. */
export const validatePluginManifest = (
  manifest: PluginManifest,
) => {
  if (manifest.apiVersion !== SDK_API_VERSION) {
    throw new Error("Unsupported CastKit SDK version.")
  }
  if (
    !/^[a-z0-9][a-z0-9._-]*$/.test(manifest.id) ||
    !manifest.name ||
    !/^\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.-]+)?$/.test(
      manifest.version,
    )
  ) {
    throw new Error("Invalid plugin identity.")
  }
  if (
    !Array.isArray(manifest.adapters) ||
    !Array.isArray(manifest.viewSpecs)
  ) {
    throw new Error(
      "A plugin must declare adapters and view specs.",
    )
  }
  const isIdentifier = (value: unknown) =>
    typeof value === "string" &&
    /^[a-z0-9][a-z0-9._-]*$/.test(value)
  manifest.adapters.forEach((adapter) => {
    if (
      !isIdentifier(adapter.id) ||
      !adapter.name ||
      !Array.isArray(adapter.settings) ||
      !Array.isArray(adapter.channelSettings) ||
      !Array.isArray(adapter.actions) ||
      !Array.isArray(adapter.channelTypes)
    ) {
      throw new Error("Invalid source adapter definition.")
    }
  })
  manifest.viewSpecs.forEach((spec) => {
    if (
      !isIdentifier(spec.id) ||
      !spec.name ||
      !Array.isArray(spec.inputs) ||
      !Array.isArray(spec.renderers) ||
      !spec.renderers.length ||
      spec.renderers.some(
        (renderer) =>
          !["browser", "image"].includes(renderer),
      ) ||
      !Array.isArray(spec.settings)
    ) {
      throw new Error("Invalid view specification.")
    }
    if (
      spec.browserEntry &&
      !/^\/(?:assets\/plugins|api\/plugins\/assets)\/[a-zA-Z0-9_./-]+\.m?js$/.test(
        spec.browserEntry,
      )
    ) {
      throw new Error(
        "Plugin browser entries must be installed local assets.",
      )
    }
    if (spec.browserEntry?.split("/").includes("..")) {
      throw new Error("Invalid plugin asset path.")
    }
  })
  return manifest
}
/** Create an installation catalog from built-ins and explicitly trusted packages. */
const createCatalogSnapshot = ({
  plugins = [],
}: {
  plugins?: CastKitPlugin[]
} = {}) => {
  const registered = [...builtinPlugins, ...plugins]
  registered.forEach((plugin) => {
    if (
      Object.entries(plugin.adapters ?? {}).some(
        ([id, factory]) =>
          typeof factory !== "function" ||
          !plugin.manifest.adapters.some(
            (adapter) => adapter.id === id,
          ),
      )
    )
      throw new Error(
        "Plugin factories must match their declared adapters.",
      )
    if (
      Object.values(plugin.contracts ?? {}).some(
        (contract) => typeof contract?.parse !== "function",
      )
    )
      throw new Error(
        "Plugin contracts must supply a parser.",
      )
  })
  const manifests = registered.map((plugin) =>
    validatePluginManifest(plugin.manifest),
  )
  const allAdapters = manifests.flatMap(
    (manifest) => manifest.adapters,
  )
  const allViews = manifests.flatMap(
    (manifest) => manifest.viewSpecs,
  )
  const assertUnique = ({
    kind,
    ids,
  }: {
    kind: string
    ids: string[]
  }) => {
    if (new Set(ids).size !== ids.length) {
      throw new Error(`Duplicate ${kind} identifier.`)
    }
  }
  assertUnique({
    kind: "plugin",
    ids: manifests.map((manifest) => manifest.id),
  })
  assertUnique({
    kind: "adapter",
    ids: allAdapters.map((adapter) => adapter.id),
  })
  assertUnique({
    kind: "view",
    ids: allViews.map((spec) => spec.id),
  })
  assertUnique({
    kind: "contract",
    ids: [
      ...Object.keys(builtinContractSchemas),
      ...registered.flatMap((plugin) =>
        Object.keys(plugin.contracts ?? {}),
      ),
    ],
  })
  const contracts = new Map<
    string,
    { parse: (data: unknown) => unknown }
  >([
    ...Object.entries(builtinContractSchemas),
    ...registered.flatMap((plugin) =>
      Object.entries(plugin.contracts ?? {}),
    ),
  ])
  const adapterFactories = new Map(
    registered.flatMap((plugin) =>
      Object.entries(plugin.adapters ?? {}),
    ),
  )
  allAdapters.forEach((adapter) => {
    if (
      !adapterFactories.has(adapter.id) ||
      adapter.channelTypes.some(
        (type) => !contracts.has(type),
      )
    ) {
      throw new Error(
        `Adapter ${adapter.id} has no factory or uses an unknown contract.`,
      )
    }
  })
  allViews.forEach((spec) => {
    if (
      spec.inputs.some(
        (input) => !contracts.has(input.type),
      )
    ) {
      throw new Error(
        `View ${spec.id} uses an unknown contract.`,
      )
    }
  })
  const presets = manifests.flatMap(
    (manifest) => manifest.presets ?? [],
  )
  assertUnique({
    kind: "preset",
    ids: presets.map((preset) => preset.id),
  })
  presets.forEach((preset) => {
    if (
      ![
        "single",
        "split",
        "grid",
        "cards",
        "rail",
        "adaptive",
      ].includes(preset.layout) ||
      !Array.isArray(preset.panels) ||
      preset.panels.length === 0 ||
      preset.panels.some(
        (panel) =>
          !allViews.some(
            (spec) => spec.id === panel.specId,
          ),
      )
    ) {
      throw new Error(
        `Invalid composition preset: ${preset.id}`,
      )
    }
  })
  return {
    presets,
    plugins: manifests,
    adapters: allAdapters,
    viewSpecs: allViews,
    contracts,
    adapterFactories,
    getViewSpec: (id: string) =>
      allViews.find((spec) => spec.id === id),
    getAdapter: (id: string) =>
      allAdapters.find((adapter) => adapter.id === id),
    validateView: (
      definition: ViewDefinition,
      channels: ChannelDefinition[],
    ) => {
      definition.panels.forEach((panel) => {
        const spec = allViews.find(
          (entry) => entry.id === panel.specId,
        )
        if (!spec) {
          throw new Error(
            `Unknown view specification: ${panel.specId}`,
          )
        }
        spec.inputs.forEach((input) => {
          const channelId = panel.bindings[input.key]
          if (!channelId && !input.isRequired) {
            return
          }
          const channel = channels.find(
            (entry) => entry.id === channelId,
          )
          if (!channel || channel.type !== input.type) {
            throw new Error(
              `Input ${input.key} requires a ${input.type} channel.`,
            )
          }
        })
        Object.keys(panel.bindings).forEach((key) => {
          if (
            !spec.inputs.some((input) => input.key === key)
          ) {
            throw new Error(`Unknown view input: ${key}`)
          }
        })
      })
    },
  }
}
/** Keep consumer references stable while atomically replacing validated extension metadata. */
export const createPlatformCatalog = (
  options: { plugins?: CastKitPlugin[] } = {},
) => {
  const state = { current: createCatalogSnapshot(options) }
  const contracts = new Map(state.current.contracts)
  const adapterFactories = new Map(
    state.current.adapterFactories,
  )
  return {
    get plugins() {
      return state.current.plugins
    },
    get presets() {
      return state.current.presets
    },
    get adapters() {
      return state.current.adapters
    },
    get viewSpecs() {
      return state.current.viewSpecs
    },
    contracts,
    adapterFactories,
    getViewSpec: (id: string) =>
      state.current.getViewSpec(id),
    getAdapter: (id: string) =>
      state.current.getAdapter(id),
    validateView: (
      definition: ViewDefinition,
      channels: ChannelDefinition[],
    ) => state.current.validateView(definition, channels),
    replacePlugins: (plugins: CastKitPlugin[]) => {
      const next = createCatalogSnapshot({ plugins })
      contracts.clear()
      next.contracts.forEach((value, key) => {
        contracts.set(key, value)
      })
      adapterFactories.clear()
      next.adapterFactories.forEach((value, key) => {
        adapterFactories.set(key, value)
      })
      state.current = next
    },
  }
}
/** Catalog interface shared by persistence, source runtime, and management routes. */
export type PlatformCatalog = ReturnType<
  typeof createPlatformCatalog
>
