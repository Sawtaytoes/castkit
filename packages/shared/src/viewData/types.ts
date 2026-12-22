import type { ContractData } from "@castkit/sdk/contracts"
/**
 * The view-data shapes Home Assistant PUSHES to CastKit over MQTT
 * (`<base>/<device>/{now_playing,queue,weather,agenda}/set`). CastKit never
 * reads HA — it renders whatever HA hands it. Both client modes consume these:
 * image mode at server render time, browser mode via the WebSocket snapshot.
 * See docs/decisions/2026-07-04-inkcast-renders-ha-pushed-data-not-reads-ha.md.
 */

export type NowPlayingData = {
  artist: string
  title: string
  album?: string
  isPlaying: boolean
  /** Artwork URL (album art / Plex poster) HA pushed, if any. */
  artworkPath?: string
  /** The artwork fetched + inlined for the image-mode render engines. */
  artworkDataUri?: string
  /**
   * Interactive-controller fields (browser mode). All optional so the original
   * minimal ePaper payload stays valid. The client computes live position as
   * `position + (now − positionUpdatedAt)` while playing — HA republishes on
   * change only, never per-second.
   */
  /** Track position in seconds, as of `positionUpdatedAtMs`. */
  positionSeconds?: number
  /** Epoch ms the position was measured (HA `media_position_updated_at`). */
  positionUpdatedAtMs?: number
  /** Track length in seconds. */
  durationSeconds?: number
  /** Player volume 0.0–1.0. */
  volume?: number
  isMuted?: boolean
}

/** One entry in the play queue, as pushed by Home Assistant. */
export type QueueItem = {
  title: string
  artist: string
  /** Artwork URL, if any. */
  artworkPath?: string
  /** Track length in seconds, if known. */
  durationSeconds?: number
  isCurrent: boolean
}

/** The play queue, including previous, current and upcoming tracks. */
export type QueueData = {
  items: readonly QueueItem[]
}

/**
 * The condition codes a Home Assistant weather entity reports. The list is
 * HA's, verbatim; CastKit maps each one to text and to a drawn mark.
 */
export const WEATHER_CONDITION_CODES = [
  "clear-night",
  "cloudy",
  "exceptional",
  "fog",
  "hail",
  "lightning",
  "lightning-rainy",
  "partlycloudy",
  "pouring",
  "rainy",
  "snowy",
  "snowy-rainy",
  "sunny",
  "windy",
  "windy-variant",
] as const

export type WeatherConditionCode =
  (typeof WEATHER_CONDITION_CODES)[number]

/** One hourly forecast entry pushed from Home Assistant `weather.get_forecasts`. */
export type WeatherHourlyForecast = {
  /** Forecast hour, epoch ms (from ISO `datetime`). */
  startMs: number
  /** Numeric temperature in the weather entity's unit. */
  temperature: number
  /** Chance of precipitation, 0–100, when present. */
  precipitationProbability?: number
  /** HA weather condition code, when known. */
  condition?: WeatherConditionCode
  /** Sustained wind speed, in `WeatherForecastData.windSpeedUnit`. */
  windSpeed?: number
  /** Wind gust speed, in `WeatherForecastData.windSpeedUnit`. */
  windGustSpeed?: number
}

/** Optional daily + hourly forecast carried beside current weather. */
export type WeatherForecastData = {
  /** Numeric current temperature for positioning along the daily range bar. */
  currentTemperature: number
  /** Today's high temperature (from `daily[0]` or derived from hourly + current). */
  highTemperature: number
  /** Today's low temperature (from `daily[0]` or derived from hourly + current). */
  lowTemperature: number
  /** Upcoming hourly forecast rows, sorted ascending by `startMs` (capped at 48). */
  hourly: readonly WeatherHourlyForecast[]
  /**
   * The weather entity's wind unit as Home Assistant spells it ("mph",
   * "km/h", "m/s", "kn", "ft/s"), when the payload carries it. Without it a
   * view cannot tell a high wind from a breeze, so it shows no wind.
   */
  windSpeedUnit?: WeatherWindSpeedUnit
  /**
   * The weather entity's temperature unit ("°F" or "°C"), when the payload
   * carries it. It lets the server guess snow from a cold wet hour whose
   * condition does not say what is falling.
   */
  temperatureUnit?: WeatherTemperatureUnit
}

/** Wind speed units Home Assistant's weather entities report. */
export const WEATHER_WIND_SPEED_UNITS = [
  "mph",
  "km/h",
  "m/s",
  "kn",
  "ft/s",
] as const

export type WeatherWindSpeedUnit =
  (typeof WEATHER_WIND_SPEED_UNITS)[number]

/** Temperature units Home Assistant's weather entities report. */
export const WEATHER_TEMPERATURE_UNITS = [
  "°F",
  "°C",
] as const

export type WeatherTemperatureUnit =
  (typeof WEATHER_TEMPERATURE_UNITS)[number]

/** Current-weather data for the weather-bearing views, pushed by HA. */
export type WeatherData = {
  /** e.g. "79°" */
  temperatureText: string
  /** e.g. "Partly cloudy" */
  conditionText: string
  /**
   * The HA code behind `conditionText`, kept so a view can draw a mark for it.
   * Absent when HA sent no condition, an unknown one, or `unavailable`.
   */
  condition?: WeatherConditionCode
  /**
   * Optional forecast slice parsed from HA `hourly`/`daily` forecast rows.
   * Absent when the payload carries only current temperature and condition.
   */
  forecast?: WeatherForecastData
}

/** One calendar event on the agenda view, as pushed by Home Assistant. */
export type AgendaEvent = {
  /**
   * Event start, epoch ms. Stored numeric (not pre-formatted) so consumers
   * format the time per panel size and re-filter "upcoming" on each minute
   * tick without a refetch.
   */
  startMs: number
  summary: string
  /** All-day events carry a date but no wall-clock time. */
  isAllDay: boolean
}

/**
 * Today's calendar agenda — the full day's events sorted ascending by start.
 * Consumers filter to upcoming and slice to their event budget at render time.
 */
export type AgendaData = {
  events: readonly AgendaEvent[]
}

/**
 * How far along a print is. `preparing` covers every pre-print stage the
 * printer reports (heating, bed levelling, purging); `printing` and `paused`
 * are the two states a person acts on while a job runs. `finished` and
 * `failed` are the two that end one: the job is over, the plate still carries
 * it, and the card stays on the glass until somebody clears the plate. A
 * printer in any other state is idle and Home Assistant leaves it out of the
 * payload entirely.
 */
export const PRINTER_JOB_STATES = [
  "preparing",
  "printing",
  "paused",
  "finished",
  "failed",
] as const

export type PrinterJobState =
  (typeof PRINTER_JOB_STATES)[number]

/** One AMS slot that supplies filament to the active print. */
export type PrinterFilamentAssignment = {
  /** Filament name, when the source reports it. */
  name?: string
  /** Filament color as `#rrggbb` or `#rrggbbaa`, when the source reports it. */
  color?: string
  /** The spool's own color name, e.g. "Mistletoe Green", when the source knows it. */
  colorName?: string
  /** Inventory color with alpha, as 6 or 8 hex digits. */
  rgba?: string
  /** Additional bands for a multicolor filament. */
  extraColors?: readonly string[]
  /** The inventory's finish, such as silk, galaxy, or marble. */
  effectType?: string
  /** The filament manufacturer, when known. */
  brand?: string
  /** Human-readable AMS and slot, for example `AMS 1, slot 2`. */
  location: string
}

/** One active printer, as carried by a source payload. */
export type PrinterJob = {
  /**
   * Stable id for this printer. It is echoed back on a pause/resume/stop
   * command, so the automation knows which machine the tap meant. HA picks it
   * (the device slug); CastKit only carries it.
   */
  id: string
  /** The printer's own name, e.g. "Magi". */
  name: string
  /** The sliced file's name, unmodified. The view shortens it for display. */
  jobName: string
  /** Print progress, 0–100. */
  percent: number
  state: PrinterJobState
  currentLayer?: number
  totalLayers?: number
  /** Minutes of print left, as the printer reports them. */
  remainingMinutes?: number
  /** Epoch ms the print is expected to finish, so the view formats the time. */
  finishAtMs?: number
  /** Plate preview URL HA pushed (an HA `image` entity's proxy path). */
  thumbnailPath?: string
  /** The loaded filament, e.g. "Matte Black PLA". */
  filamentText?: string
  /** That filament's color as `#rrggbb` or `#rrggbbaa`, preserving translucence. */
  filamentColor?: string
  /** Every AMS slot used by this print, in source order. */
  filaments?: readonly PrinterFilamentAssignment[]
  /** The nozzle in use, e.g. "0.4 mm hardened steel". */
  nozzleText?: string
  /**
   * A fault the printer is reporting. Present means the card shows its problem
   * banner; the text is HA's, because only HA can read the HMS code table.
   */
  problemText?: string
}

/**
 * Every printer that is printing right now, in the order Home Assistant sent
 * them. An empty list is meaningful: it is how the view knows to say that
 * nothing is printing, rather than holding the last job on the glass forever.
 */
export type PrintersData = {
  printers: readonly PrinterJob[]
}

/**
 * The filament scale and inventory a workbench panel shows. Defined once, in
 * the SDK's `spools.v1` contract, because the same data reaches a panel two
 * ways: the platform's channel cache and the device page's socket.
 */
export type SpoolsData = ContractData["spools.v1"]
