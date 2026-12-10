import { isVisible } from "@castkit/sdk/conditions"
import type {
  ChannelSnapshot,
  ContractData,
  ViewPanel,
} from "@castkit/sdk/contracts"
import { selectPanelData } from "@castkit/sdk/panelSelection"
import type { ViewInput } from "@castkit/sdk/plugin"
import type { JSX } from "preact"
import { AmsFilaments } from "../views/AmsFilaments.tsx"
import { CompactMusicPlayer } from "../views/CompactMusicPlayer.tsx"
import { CutterStatus } from "../views/CutterStatus.tsx"
import { DisplayTest } from "../views/DisplayTest.tsx"
import { FilamentSpoolScale } from "../views/FilamentSpoolScale.tsx"
import { MusicPlayer } from "../views/MusicPlayer.tsx"
import { TouchTest } from "../views/TouchTest.tsx"
import { readTrackFocusSeconds } from "../views/trackSpotlight.ts"
import { BuiltinView } from "./BuiltinView.tsx"
import { useDisplayProperties } from "./displayProperties.ts"
import { PluginView } from "./PluginView.tsx"
import { PrintersView } from "./PrintersView.tsx"
import type { PanelAction } from "./protocol.ts"
import { RipDeckView } from "./RipDeckView.tsx"
import { structuredSetting } from "./viewSettings.ts"

/** Resolve each panel's own bindings; no shared mutable view data crosses panels. */
export const Panel = ({
  panel,
  layoutStyle,
  compositionKey,
  channels,
  isControlEnabled,
  controlDisabledReason,
  onAction,
  browserEntry,
  inputs,
}: {
  compositionKey?: string
  layoutStyle?: JSX.CSSProperties
  panel: ViewPanel
  channels: Record<string, ChannelSnapshot>
  isControlEnabled: boolean
  controlDisabledReason?: string
  browserEntry?: string
  inputs?: ViewInput[]
  onAction: (action: PanelAction) => Promise<void>
}) => {
  const properties = useDisplayProperties()
  const isCompactMusic =
    panel.settings.presentation === "compact"
  const source =
    channels[
      panel.bindings.data ??
        (panel.specId === "idle-dashboard"
          ? undefined
          : Object.values(panel.bindings)[0]) ??
        ""
    ]
  const selectedData = selectPanelData({
    ...panel,
    data: source?.data,
  })
  const aiUsageDetails =
    panel.specId === "ai-usage"
      ? (selectPanelData({
          ...panel,
          data: source?.data,
          isSummary: false,
        }) as ContractData["ai-usage.v1"] | undefined)
      : undefined
  const title =
    typeof panel.settings.title === "string" &&
    panel.settings.title
      ? panel.settings.title
      : panel.specId.replaceAll("-", " ")
  const requestAction = (
    action: string,
    payload?: Record<string, unknown>,
  ) => onAction({ panelId: panel.id, action, payload })
  const boundEntities = Object.values(
    panel.bindings,
  ).flatMap((channelId) => {
    const channel = channels[channelId]
    return channel?.type === "entities.v1" && channel.data
      ? (channel.data as ContractData["entities.v1"])
          .entities
      : []
  })
  if (
    !isVisible({
      condition:
        panel.settings.visibleWhen ??
        panel.settings.visibleWhenJson,
      entities: boundEntities,
      matchMedia: (query) =>
        window.matchMedia(query).matches,
    })
  ) {
    return null
  }
  const isClock =
    panel.specId === "clock" ||
    panel.specId === "ambient" ||
    panel.specId === "idle-dashboard" ||
    panel.specId === "text"
  const isLocalView =
    panel.specId === "ams" ||
    panel.specId === "cutter-status" ||
    panel.specId === "filament-spool-scale" ||
    panel.specId === "music-player" ||
    panel.specId === "touch-test" ||
    panel.specId === "display-test"
  const declaredInputs =
    inputs ??
    (Object.keys(panel.bindings).length
      ? Object.keys(panel.bindings).map((key) => ({
          key,
          label: key,
          type: "",
          isRequired: true,
        }))
      : isClock || browserEntry
        ? []
        : [
            {
              key: "data",
              label: "Data",
              type: "",
              isRequired: true,
            },
          ])
  const observedInputs = declaredInputs.filter(
    (input) =>
      input.isRequired || panel.bindings[input.key],
  )
  const isSourceReady = observedInputs.every(
    (input) =>
      channels[panel.bindings[input.key] ?? ""]?.status ===
      "ready",
  )
  if (
    isSourceReady &&
    panel.settings.presentation === "home" &&
    ["entities", "charts"].includes(panel.specId)
  ) {
    const data = selectedData as
      | ContractData["entities.v1"]
      | undefined
    const entityIds = structuredSetting({
      settings: panel.settings,
      key: "entityIds",
    })
    const conditions = structuredSetting({
      settings: panel.settings,
      key: "entityVisibility",
    }) as Record<string, unknown> | undefined
    const hasEntities = data?.entities.some(
      (entity) =>
        (!Array.isArray(entityIds) ||
          entityIds.includes(entity.id)) &&
        isVisible({
          condition: conditions?.[entity.id],
          entities: data.entities,
          matchMedia: (query) =>
            window.matchMedia(query).matches,
        }),
    )
    const fields = structuredSetting({
      settings: panel.settings,
      key: "attributeFields",
    })
    const actions = structuredSetting({
      settings: panel.settings,
      key: "actionButtons",
    })
    if (
      !hasEntities &&
      !(Array.isArray(fields) && fields.length) &&
      !(Array.isArray(actions) && actions.length)
    )
      return null
  }
  const isWaiting =
    !source ||
    source.data === null ||
    source.data === undefined
  return (
    <section
      class="platform-panel"
      style={layoutStyle}
      aria-label={title}
      data-spec={panel.specId}
      data-compact-history={String(
        panel.specId === "charts" &&
          panel.settings.presentation === "home" &&
          panel.settings.isCompactHistory === true,
      )}
      data-composition-key={compositionKey}
    >
      {typeof panel.settings.title === "string" &&
      panel.settings.title ? (
        <h2 class="platform-panel-title">
          {panel.settings.title}
        </h2>
      ) : null}
      {observedInputs
        .filter(
          (input) =>
            !(
              panel.specId === "idle-dashboard" &&
              input.key === "music"
            ) &&
            channels[panel.bindings[input.key] ?? ""]
              ?.status !== "ready",
        )
        .map((input) => {
          const channel =
            channels[panel.bindings[input.key] ?? ""]
          return (
            <p
              class="platform-source-status"
              role="status"
              key={input.key}
            >
              {input.label}:{" "}
              {!channel
                ? "Choose a data channel for this view."
                : channel.status === "waiting"
                  ? "Waiting for data…"
                  : channel.status === "stale"
                    ? "Data is out of date · Controls unavailable"
                    : `Source unavailable${channel.error ? `: ${channel.error}` : ""}`}
              {channel?.updatedAt ? (
                <span>
                  Last update:{" "}
                  {new Date(
                    channel.updatedAt,
                  ).toLocaleString()}
                </span>
              ) : null}
            </p>
          )
        })}
      {browserEntry ? (
        <PluginView
          key={browserEntry}
          entry={browserEntry}
          panel={panel}
          channels={channels}
          isControlEnabled={
            isControlEnabled &&
            properties.isInteractive &&
            isSourceReady
          }
          onAction={onAction}
        />
      ) : isClock || isLocalView || !isWaiting ? (
        panel.specId === "ams" ? (
          <AmsFilaments
            data={
              (source?.data as ContractData["ams.v1"]) ??
              null
            }
            initialLayout={
              typeof panel.settings.layout === "string"
                ? panel.settings.layout
                : "cards"
            }
          />
        ) : panel.specId === "cutter-status" ? (
          <CutterStatus
            data={
              (source?.data as
                | ContractData["cutters.v1"]
                | undefined) ?? null
            }
          />
        ) : panel.specId === "filament-spool-scale" ? (
          <FilamentSpoolScale
            data={
              (source?.data as ContractData["spools.v1"]) ??
              null
            }
            onAction={requestAction}
            isControlEnabled={
              isControlEnabled &&
              properties.isInteractive &&
              isSourceReady
            }
          />
        ) : panel.specId === "touch-test" ? (
          <TouchTest />
        ) : panel.specId === "display-test" ? (
          <DisplayTest />
        ) : panel.specId === "printer-status" ? (
          <PrintersView
            data={
              selectedData as ContractData["printers.v1"]
            }
            cameras={
              channels[panel.bindings.cameras ?? ""]
                ?.data as
                | ContractData["cameras.v1"]
                | undefined
            }
            isControlEnabled={
              isControlEnabled &&
              properties.isInteractive &&
              isSourceReady
            }
            controlDisabledReason={
              !properties.isInteractive
                ? "Controls unavailable on this display"
                : !isSourceReady
                  ? "Source unavailable · Controls disabled"
                  : controlDisabledReason
            }
            onAction={requestAction}
            settings={panel.settings}
          />
        ) : panel.specId === "music-player" ? (
          isCompactMusic ? (
            <CompactMusicPlayer
              data={
                (source?.data as
                  | ContractData["music-player.v1"]
                  | undefined) ?? null
              }
              layout={
                panel.settings.layout === "wide-waveform"
                  ? "wide-waveform"
                  : "side-by-side"
              }
              isLyricsTabVisible={
                panel.settings.isLyricsTabVisible !== false
              }
              playedRowCount={
                typeof panel.settings.playedRowCount ===
                "number"
                  ? Math.min(
                      10,
                      Math.max(
                        0,
                        panel.settings.playedRowCount,
                      ),
                    )
                  : 2
              }
              trackFocusSeconds={readTrackFocusSeconds(
                panel.settings.trackFocusSeconds,
              )}
              observationKey={
                panel.bindings.data ?? panel.id
              }
              isSourceReady={isSourceReady}
              isControlEnabled={
                isControlEnabled &&
                properties.isInteractive &&
                isSourceReady
              }
              onAction={requestAction}
            />
          ) : (
            <MusicPlayer
              data={
                (source?.data as
                  | ContractData["music-player.v1"]
                  | undefined) ?? null
              }
              layout={
                panel.settings.layout === "wide-waveform"
                  ? "wide-waveform"
                  : "side-by-side"
              }
              isLyricsTabVisible={
                panel.settings.isLyricsTabVisible !== false
              }
              playedRowCount={
                typeof panel.settings.playedRowCount ===
                "number"
                  ? Math.min(
                      10,
                      Math.max(
                        0,
                        panel.settings.playedRowCount,
                      ),
                    )
                  : 2
              }
              isControlEnabled={
                isControlEnabled &&
                properties.isInteractive &&
                isSourceReady
              }
              onAction={requestAction}
            />
          )
        ) : panel.specId === "rip-deck" ? (
          <RipDeckView
            data={
              selectedData as ContractData["rip-deck.v1"]
            }
            isControlEnabled={
              isControlEnabled &&
              properties.isInteractive &&
              isSourceReady
            }
            onAction={requestAction}
            settings={panel.settings}
          />
        ) : (
          <BuiltinView
            aiUsageDetails={aiUsageDetails}
            panel={panel}
            data={selectedData}
            snapshots={
              channels[panel.bindings.snapshots ?? ""]
                ?.data as
                | ContractData["cameras.v1"]
                | undefined
            }
            points={
              channels[panel.bindings.points ?? ""]?.data as
                | ContractData["kids-points.v1"]
                | undefined
            }
            musicPlayer={
              panel.bindings.music
                ? {
                    data: (channels[panel.bindings.music]
                      ?.data ?? null) as
                      | ContractData["music-player.v1"]
                      | null,
                    layout: "side-by-side",
                    isLyricsTabVisible: true,
                    playedRowCount: 2,
                    observationKey: panel.bindings.music,
                    isSourceReady:
                      channels[panel.bindings.music]
                        ?.status === "ready",
                    sourceNotice:
                      channels[panel.bindings.music]
                        ?.status === "ready"
                        ? undefined
                        : channels[panel.bindings.music]
                              ?.status === "stale"
                          ? "Music data is out of date"
                          : "Music source unavailable",
                    isControlEnabled:
                      isControlEnabled &&
                      properties.isInteractive &&
                      channels[panel.bindings.music]
                        ?.status === "ready",
                    onAction: (action, payload) =>
                      onAction({
                        panelId: panel.id,
                        input: "music",
                        action,
                        payload,
                      }),
                  }
                : undefined
            }
            weather={
              channels[panel.bindings.weather ?? ""]
                ?.data as
                | ContractData["weather.v1"]
                | undefined
            }
            isControlEnabled={
              isControlEnabled &&
              properties.isInteractive &&
              (isSourceReady || isClock)
            }
            onAction={requestAction}
          />
        )
      ) : null}
    </section>
  )
}
