import type {
  ContractData,
  ViewPanel,
} from "@castkit/sdk/contracts"
import { ACKNOWLEDGE_SERVER_ISSUE } from "@castkit/sdk/serverHealth"
import type { BrowserClockConfig } from "@castkit/shared/protocol/ws"
import {
  WEATHER_CONDITION_CODES,
  type WeatherConditionCode,
  type WeatherData,
} from "@castkit/shared/viewData/types"
import type { ComponentProps } from "preact"
import { useEffect, useState } from "preact/hooks"
import { formatClockTime } from "../time.ts"
import { useIsShortPanel } from "../useIsShortPanel.ts"
import { AmbientFace } from "../views/Ambient.tsx"
import { CalendarFace } from "../views/Calendar.tsx"
import { ClockFace } from "../views/Clock.tsx"
import type { CompactMusicPlayer } from "../views/CompactMusicPlayer.tsx"
import { AgendaView } from "./AgendaView.tsx"
import { AiUsageView } from "./AiUsageView.tsx"
import { useCompositionVisibility } from "./CompositionVisibility.ts"
import { DeferredCamerasView } from "./DeferredCamerasView.tsx"
import { useDisplayProperties } from "./displayProperties.ts"
import { EntitiesView } from "./EntitiesView.tsx"
import { GpuWorkView } from "./GpuWorkView.tsx"
import { IdleDashboard } from "./IdleDashboard.tsx"
import { KidsPointsView } from "./KidsPointsView.tsx"
import { PointsHistoryView } from "./PointsHistoryView.tsx"
import { safeMediaUrl } from "./protocol.ts"
import { QueuePicker } from "./QueuePicker.tsx"
import { RecipeView } from "./RecipeView.tsx"
import { ReportContent } from "./ReportContent.tsx"
import { ScoreboardView } from "./ScoreboardView.tsx"
import { ServersView } from "./ServersView.tsx"
import { TimersView } from "./TimersView.tsx"
import { WeatherView } from "./WeatherView.tsx"

const useClock = () => {
  const isVisible = useCompositionVisibility()
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!isVisible) return
    const timer = setInterval(
      () => setNow(Date.now()),
      1000,
    )
    return () => clearInterval(timer)
  }, [isVisible])
  return isVisible ? Date.now() : now
}

/** A panel's own clock settings, in the shape the device-page faces format with. */
const readClockConfig = (
  settings: Record<string, unknown>,
): BrowserClockConfig => ({
  isTwelveHour: settings.hour12 !== false,
  isNumericDate: false,
})

/** The faces draw a mark only for a condition code CastKit knows. */
const readWeather = (
  weather: ContractData["weather.v1"] | undefined,
): WeatherData | undefined =>
  weather && {
    temperatureText: weather.temperatureText,
    conditionText: weather.conditionText,
    condition:
      weather.condition &&
      (
        WEATHER_CONDITION_CODES as readonly string[]
      ).includes(weather.condition)
        ? (weather.condition as WeatherConditionCode)
        : undefined,
  }

/** Photo presentation belongs to the view, while the selected assets belong to the channel. */
const PhotosView = ({
  data,
  settings,
  now,
}: {
  now: number
  data: ContractData["images.v1"]
  settings: Record<string, unknown>
}) => {
  const interval = Math.max(
    5,
    Number(
      settings.intervalSeconds ??
        Number(settings.photoIntervalMinutes ?? 5) * 60,
    ),
  )
  const index = Math.floor(
    now /
      ((Number.isFinite(interval) ? interval : 300) * 1000),
  )
  const image = data.images[index % data.images.length]
  if (!image) {
    return (
      <div class="platform-empty">No photos available</div>
    )
  }
  const faces = image.faces ?? []
  const focalPoint =
    faces.length && image.width && image.height
      ? `${Math.max(0, Math.min(100, (faces.reduce((total, face) => total + (face.x1 + face.x2) / 2, 0) / faces.length / image.width) * 100))}% ${Math.max(0, Math.min(100, (faces.reduce((total, face) => total + (face.y1 + face.y2) / 2, 0) / faces.length / image.height) * 100))}%`
      : "center"
  return (
    <figure class="platform-photo">
      <img
        src={safeMediaUrl(image.url)}
        alt={image.title ?? ""}
        style={{
          objectFit:
            settings.fit === "cover" ? "cover" : "contain",
          objectPosition: focalPoint,
        }}
      />
      {settings.hasCaption !== false && image.title ? (
        <figcaption>{image.title}</figcaption>
      ) : null}
    </figure>
  )
}

/** Built-in views consume typed channel values without knowing their source adapter. */
export const BuiltinView = ({
  panel,
  aiUsageDetails,
  data,
  weather,
  snapshots,
  points,
  musicPlayer,
  isControlEnabled,
  onAction,
}: {
  panel: ViewPanel
  aiUsageDetails?: ContractData["ai-usage.v1"]
  data: unknown
  /** The optional `weather` binding the clock and agenda faces carry. */
  weather?: ContractData["weather.v1"]
  points?: ContractData["kids-points.v1"]
  musicPlayer?: ComponentProps<typeof CompactMusicPlayer>
  snapshots?: ContractData["cameras.v1"]
  isControlEnabled: boolean
  onAction: (
    action: string,
    payload?: Record<string, unknown>,
  ) => Promise<void>
}) => {
  const now = useClock()
  const properties = useDisplayProperties()
  const isShortPanel = useIsShortPanel()
  switch (panel.specId) {
    case "recipe":
      return (
        <RecipeView
          data={
            data as import("@castkit/sdk/recipe").RecipeDisplay
          }
        />
      )
    case "idle-dashboard":
      return (
        <IdleDashboard
          now={now}
          clock={{
            ...readClockConfig(panel.settings),
            timeZone:
              typeof panel.settings.timeZone === "string"
                ? panel.settings.timeZone
                : undefined,
          }}
          agenda={
            data as ContractData["agenda.v1"] | undefined
          }
          weather={weather}
          points={points}
          musicPlayer={musicPlayer}
        />
      )
    case "text":
      return (
        <ReportContent
          content={
            typeof panel.settings.content === "string"
              ? panel.settings.content
              : ""
          }
        />
      )
    case "ambient":
    case "clock":
      if (properties.hasClockMinutes) {
        return panel.specId === "ambient" ? (
          <AmbientFace
            currentMillis={now}
            clock={readClockConfig(panel.settings)}
            weather={readWeather(weather)}
          />
        ) : (
          <ClockFace
            currentMillis={now}
            clock={readClockConfig(panel.settings)}
          />
        )
      }
      return (
        <div class="platform-clock">
          {properties.hasClockMinutes ? (
            <time dateTime={new Date(now).toISOString()}>
              {formatClockTime(
                now,
                readClockConfig(panel.settings),
              )}
            </time>
          ) : null}
          <p>
            {new Date(now).toLocaleDateString([], {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </p>
        </div>
      )
    case "weather":
      return (
        <WeatherView
          data={data as ContractData["weather.v1"]}
          forecastType={panel.settings.forecastType}
        />
      )
    case "calendar":
    case "agenda":
      // The short landscape panel keeps the one-row header and five rows
      // chosen for it on 2026-09-11; a split pane keeps the fitted list.
      return isShortPanel && properties.hasClockMinutes ? (
        <CalendarFace
          currentMillis={now}
          clock={readClockConfig(panel.settings)}
          weather={readWeather(weather)}
          agenda={data as ContractData["agenda.v1"]}
        />
      ) : (
        <AgendaView
          data={data as ContractData["agenda.v1"]}
          now={now}
        />
      )
    case "photo-frame":
    case "photos":
      return (
        <PhotosView
          data={data as ContractData["images.v1"]}
          settings={panel.settings}
          now={now}
        />
      )
    case "now-playing": {
      const media = data as ContractData["now-playing.v1"]
      return (
        <div class="platform-media">
          {safeMediaUrl(media.artworkPath) ? (
            <img
              alt=""
              src={safeMediaUrl(media.artworkPath)}
            />
          ) : null}
          <div>
            <p>
              {media.isPlaying ? "Now playing" : "Paused"}
            </p>
            <h2>{media.title || "Nothing playing"}</h2>
            <p>{media.artist}</p>
            {media.album ? <p>{media.album}</p> : null}
            {media.durationSeconds &&
            properties.hasClockSeconds ? (
              <progress
                aria-label="Track progress"
                value={Math.min(
                  media.durationSeconds,
                  (media.positionSeconds ?? 0) +
                    (media.isPlaying &&
                    media.positionUpdatedAtMs
                      ? Math.max(
                          0,
                          now - media.positionUpdatedAtMs,
                        ) / 1000
                      : 0),
                )}
                max={media.durationSeconds}
              />
            ) : null}
            {isControlEnabled ? (
              <div class="platform-actions">
                <button
                  type="button"
                  onClick={() =>
                    void onAction("media_previous_track", {
                      entityId: media.entityId,
                    })
                  }
                >
                  Previous
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void onAction(
                      media.isPlaying
                        ? "media_pause"
                        : "media_play",
                      { entityId: media.entityId },
                    )
                  }
                >
                  {media.isPlaying ? "Pause" : "Play"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void onAction("media_next_track", {
                      entityId: media.entityId,
                    })
                  }
                >
                  Next
                </button>
              </div>
            ) : null}
          </div>
        </div>
      )
    }
    case "print-queue":
    case "queue": {
      const queue = data as ContractData["queue.v1"]
      return (
        <div class="platform-agenda">
          <h2>Queue</h2>
          {queue.items.map((item, index) => (
            <article key={`${item.title}:${index}`}>
              <span>
                {item.isCurrent
                  ? panel.specId === "print-queue"
                    ? "Printing"
                    : "Playing"
                  : index + 1}
              </span>
              <div>
                <h3>{item.title}</h3>
                <p>{item.artist}</p>
              </div>
            </article>
          ))}
        </div>
      )
    }
    case "cameras":
      return (
        <DeferredCamerasView
          data={data as ContractData["cameras.v1"]}
          settings={panel.settings}
        />
      )
    case "camera-alert":
      return (
        <DeferredCamerasView
          data={data as ContractData["cameras.v1"]}
          settings={panel.settings}
          isAlert
          snapshots={snapshots}
        />
      )
    case "ai-usage":
      return (
        <AiUsageView
          detailData={aiUsageDetails}
          data={data as ContractData["ai-usage.v1"]}
          now={now}
          settings={panel.settings}
        />
      )
    case "servers":
      return (
        <ServersView
          data={data as ContractData["servers.v1"]}
          settings={panel.settings}
          now={now}
          onAcknowledge={
            isControlEnabled
              ? (key) =>
                  void onAction(ACKNOWLEDGE_SERVER_ISSUE, {
                    key,
                  })
              : undefined
          }
        />
      )
    case "gpu-work":
      return (
        <GpuWorkView
          data={data as ContractData["servers.v1"]}
          now={now}
        />
      )
    case "points-history":
      return (
        <PointsHistoryView
          data={data as ContractData["points-history.v1"]}
          settings={panel.settings}
        />
      )
    case "kids-points":
      return (
        <KidsPointsView
          data={data as ContractData["kids-points.v1"]}
          now={now}
          settings={panel.settings}
        />
      )
    case "points": {
      const points = data as ContractData["points.v1"]
      const isExpired =
        points.expiresAt !== undefined &&
        Date.parse(points.expiresAt) <= now
      return (
        <div class="platform-clock">
          <h2>{points.name}</h2>
          {!isExpired && points.awarded !== undefined ? (
            <strong class="platform-points-award">
              {points.awarded >= 0 ? "+" : ""}
              {points.awarded} points
            </strong>
          ) : null}
          {points.total !== undefined ? (
            <p>{points.total} total points</p>
          ) : null}
          {points.pointsToday !== undefined ? (
            <p>{points.pointsToday} points today</p>
          ) : null}
          {!isExpired && points.message ? (
            <p>{points.message}</p>
          ) : null}
        </div>
      )
    }
    case "queue-picker":
      return (
        <QueuePicker
          data={data as ContractData["queue-picker.v1"]}
          now={now}
          isControlEnabled={isControlEnabled}
          onAction={onAction}
        />
      )
    case "announcements": {
      const announcements =
        data as ContractData["announcements.v1"]
      const current = announcements.current
      return (
        <div class="announcement-standalone">
          <strong>
            {current?.title || "Announcements"}
          </strong>
          <p>
            {current?.message ||
              "Listening for announcements"}
          </p>
          {current?.target ? (
            <small>{current.target}</small>
          ) : null}
        </div>
      )
    }
    case "scoreboard":
      return (
        <ScoreboardView
          data={data as ContractData["scoreboard.v1"]}
          now={now}
        />
      )
    case "timers":
      return (
        <TimersView
          data={data as ContractData["entities.v1"]}
          now={now}
          settings={panel.settings}
          isControlEnabled={isControlEnabled}
          onAction={onAction}
        />
      )
    case "entities":
    case "map":
    case "charts":
      return (
        <EntitiesView
          data={data as ContractData["entities.v1"]}
          mode={panel.specId}
          settings={panel.settings}
          now={now}
          isControlEnabled={isControlEnabled}
          onAction={onAction}
        />
      )
    default:
      return (
        <div class="platform-empty">
          <h2>View unavailable</h2>
          <p>
            Install the {panel.specId} view package to use
            this panel.
          </p>
        </div>
      )
  }
}
