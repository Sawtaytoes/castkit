import type {
  ContractData,
  ViewPanel,
} from "@castkit/sdk/contracts"
import { getRunningKids } from "@castkit/sdk/kidsPointsScan"
import { isRipBayActive } from "@castkit/sdk/ripActivity"
import {
  evaluateServers,
  getActiveGpuHosts,
  readAcknowledgedServerIssues,
  readServerThresholds,
} from "@castkit/sdk/serverHealth"
import {
  useLayoutEffect,
  useRef,
  useState,
} from "preact/hooks"
import { splitQueue } from "../views/musicPlayerModel.ts"
import {
  readAlertPercent,
  selectProviderRows,
} from "./aiUsageRows.ts"
import { useCompositionVisibility } from "./CompositionVisibility.ts"
import { chooseCompositionLayout } from "./compositionLayout.ts"
import { chooseFocusedCompositionLayout } from "./focusedCompositionLayout.ts"
import {
  getGpuWorkHeight,
  selectGpuLines,
} from "./GpuWorkView.tsx"
import { getPrinterTileFactsHeight } from "./PrinterTile.tsx"
import { measurePrinterFacts } from "./printerContentFit.ts"
import {
  getServerAlertsHeight,
  selectServerAlerts,
} from "./ServerAlertsPanel.tsx"
import { getDisplayScale } from "./useFittedUnit.ts"

/** From this content width a panel uses its `wideContentHeight` setting. */
const WIDE_CONTENT_WIDTH = 760
/**
 * A wide panel reads well slightly smaller than designed, and keeping its full
 * width matters more: only there do the graph and both CPUs stand side by side.
 */
const getReadableScale = (width: number) =>
  width >= WIDE_CONTENT_WIDTH ? 0.85 : 1

const readPositive = (value: unknown) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0
    ? parsed
    : undefined
}

/** Panels that know their own height: server alerts, GPU work, and any panel whose settings name one. */
const readContentHeight = ({
  panel,
  servers,
}: {
  panel: ViewPanel
  servers?: ContractData["servers.v1"]
}) => {
  if (servers && panel.specId === "gpu-work") {
    const rowCounts = selectGpuLines(
      getActiveGpuHosts({
        data: servers,
        nowMs: Date.now(),
      }),
    ).lines.map(({ rowCount }) => rowCount)
    return (width: number) =>
      getGpuWorkHeight({ rowCounts, width }) *
      getReadableScale(width)
  }
  if (servers && panel.settings.presentation === "alerts") {
    const { overloadedHost, rows } = selectServerAlerts({
      hosts: servers.hosts,
      issues: evaluateServers({
        data: servers,
        thresholds: readServerThresholds(panel.settings),
        nowMs: Date.now(),
        acknowledged: readAcknowledgedServerIssues(
          panel.settings,
        ),
      }).issues,
      isWatchIncluded:
        panel.settings.isWatchIncludedInAlerts !== false,
    })
    return (width: number) =>
      getServerAlertsHeight({
        isPictured: overloadedHost !== undefined,
        rowCount: rows.length,
        width,
      }) * getReadableScale(width)
  }
  const contentHeight = readPositive(
    panel.settings.contentHeight,
  )
  const wideContentHeight =
    readPositive(panel.settings.wideContentHeight) ??
    contentHeight
  return contentHeight && wideContentHeight
    ? (width: number) =>
        width >= WIDE_CONTENT_WIDTH
          ? wideContentHeight
          : contentHeight
    : undefined
}

/** Measure actual content, then spend remaining space in priority order. */
export const useCompositionLayout = ({
  panels,
  mode,
  data,
  focusedKey,
  navigationRevision = 0,
}: {
  panels: { key: string; panel: ViewPanel }[]
  mode: string
  focusedKey?: string
  navigationRevision?: number
  data: Record<string, unknown>
}) => {
  const isVisible = useCompositionVisibility()
  const element = useRef<HTMLDivElement>(null)
  const [committed, setCommitted] = useState<{
    layout:
      | ReturnType<typeof chooseCompositionLayout>
      | ReturnType<typeof chooseFocusedCompositionLayout>
    revision: number
  }>()
  useLayoutEffect(() => {
    const container = element.current
    if (!container) return
    if (
      !focusedKey &&
      !["cards", "rail", "adaptive"].includes(mode)
    ) {
      setCommitted((previous) =>
        previous?.layout === undefined &&
        (previous?.revision ?? 0) === navigationRevision
          ? previous
          : {
              layout: undefined,
              revision: navigationRevision,
            },
      )
      return
    }
    const measure = () => {
      const computed = getComputedStyle(container)
      const gap =
        Number.parseFloat(computed.columnGap) || 12
      const renderedPanels = new Map(
        Array.from(
          container.querySelectorAll<HTMLElement>(
            "[data-composition-key]",
          ),
        ).map((panel) => [
          panel.dataset.compositionKey,
          panel,
        ]),
      )
      const items = panels.map(({ key, panel }) => {
        const child = renderedPanels.get(key)
        const image = child?.querySelector<
          HTMLImageElement | HTMLVideoElement
        >(".platform-printer-image")
        const isPrinter = panel.specId === "printer-status"
        const points =
          panel.specId === "kids-points"
            ? (data[key] as
                | ContractData["kids-points.v1"]
                | undefined)
            : undefined
        const hasRunningActivity = points
          ? getRunningKids({
              data: points,
              now: Date.now(),
            }).length > 0
          : false
        const ripDeck =
          panel.specId === "rip-deck"
            ? (data[key] as
                | ContractData["rip-deck.v1"]
                | undefined)
            : undefined
        const ripCount =
          ripDeck?.bays.filter(isRipBayActive).length
        const usage =
          panel.specId === "ai-usage"
            ? (data[key] as
                | ContractData["ai-usage.v1"]
                | undefined)
            : undefined
        const servers =
          panel.specId === "servers" ||
          panel.specId === "gpu-work"
            ? (data[key] as
                | ContractData["servers.v1"]
                | undefined)
            : undefined
        const getDesignHeight = readContentHeight({
          panel,
          servers,
        })
        const displayScale = getDisplayScale()
        const getContentHeight =
          getDesignHeight &&
          ((width: number) =>
            getDesignHeight(width / displayScale) *
            displayScale)
        const usageRows =
          usage && !getContentHeight
            ? selectProviderRows({
                providers: usage.providers,
                alertPercent: readAlertPercent(
                  panel.settings,
                ),
              })
            : undefined
        const childStyle = child
          ? getComputedStyle(child)
          : undefined
        const pixels = (value: string | undefined) =>
          Number.parseFloat(value ?? "") || 0
        const insetWidth =
          pixels(childStyle?.paddingLeft) +
          pixels(childStyle?.paddingRight) +
          pixels(childStyle?.borderLeftWidth) +
          pixels(childStyle?.borderRightWidth)
        const insetHeight =
          pixels(childStyle?.paddingTop) +
          pixels(childStyle?.paddingBottom) +
          pixels(childStyle?.borderTopWidth) +
          pixels(childStyle?.borderBottomWidth)
        const ripHeading = ripCount
          ? child?.querySelector<HTMLElement>(
              ":scope > .platform-panel-title",
            )
          : undefined
        const ripHeadingHeight = ripHeading
          ? ripHeading.offsetHeight +
            pixels(
              getComputedStyle(ripHeading).marginBlockEnd,
            )
          : 0
        return {
          key,
          isPrinter,
          isTile: Boolean(
            child?.querySelector(".printer-tile"),
          ),
          ripCount,
          pointsCount:
            panel.settings.isPersistentSummary === true &&
            panel.settings.isCompactSummary !== true &&
            panels.some(
              (item) =>
                item.panel.specId === "music-player" &&
                item.panel.settings.presentation ===
                  "compact",
            )
              ? points?.kids.length
              : undefined,
          queueRowCount:
            panel.specId === "music-player"
              ? splitQueue({
                  items:
                    (
                      data[key] as
                        | ContractData["music-player.v1"]
                        | undefined
                    )?.queue?.items ?? [],
                  currentIndex: (
                    data[key] as
                      | ContractData["music-player.v1"]
                      | undefined
                  )?.queue?.currentIndex,
                  playedRowCount: 0,
                }).upcoming.length
              : undefined,
          isOptional:
            panel.specId === "music-player" &&
            panel.settings.presentation === "compact",
          focusMinimumWidth:
            panel.specId === "music-player"
              ? 760
              : // One server's details use the whole display.
                panel.specId === "servers"
                ? Number.POSITIVE_INFINITY
                : undefined,
          getContentHeight,
          summaryHeight:
            panel.settings.isCompactSummary === true
              ? (hasRunningActivity ? 112 : 72) +
                insetHeight
              : undefined,
          priority: Number.isFinite(
            Number(panel.settings.priority),
          )
            ? Number(panel.settings.priority)
            : panel.specId === "servers" &&
                panel.settings.presentation === "alerts"
              ? 4
              : isPrinter
                ? 3
                : panel.specId === "rip-deck"
                  ? 2
                  : panel.specId === "music-player"
                    ? 0
                    : 1,
          aspectRatio: isPrinter
            ? image instanceof HTMLVideoElement &&
              image.videoWidth &&
              image.videoHeight
              ? image.videoWidth / image.videoHeight
              : image instanceof HTMLImageElement &&
                  image.naturalWidth &&
                  image.naturalHeight
                ? image.naturalWidth / image.naturalHeight
                : 16 / 9
            : undefined,
          usageRows,
          insetWidth,
          insetHeight: insetHeight + ripHeadingHeight,
          minimumWidth: isPrinter
            ? 180
            : getContentHeight
              ? 240
              : usage
                ? 160
                : panel.specId === "servers" &&
                    panel.settings.presentation === "alerts"
                  ? 220
                  : 240,
          minimumHeight: isPrinter
            ? 0
            : panel.specId === "ai-usage"
              ? 104
              : panel.specId === "servers" &&
                  panel.settings.presentation === "alerts"
                ? 120
                : panel.specId === "music-player" &&
                    panel.settings.presentation ===
                      "compact"
                  ? 112 + insetHeight
                  : 180,
        }
      })
      const measured = new Map<string, number>()
      const input: Parameters<
        typeof chooseCompositionLayout
      >[0] = {
        width: container.clientWidth,
        height: container.clientHeight,
        gap,
        items,
        mode: mode as "cards" | "rail" | "adaptive",
        measureFacts: (key, width, detailLevel = 0) => {
          const cacheKey = `${key}:${width}:${detailLevel}`
          const cached = measured.get(cacheKey)
          if (cached !== undefined) return cached
          const panelElement = renderedPanels.get(key)
          const body =
            panelElement?.querySelector<HTMLElement>(
              ".printer-body",
            )
          if (panelElement?.querySelector(".printer-tile"))
            return getPrinterTileFactsHeight(width)
          if (!body || !panelElement) return 220
          const panelStyle = getComputedStyle(panelElement)
          const insetWidth =
            Number.parseFloat(panelStyle.paddingLeft) +
            Number.parseFloat(panelStyle.paddingRight) +
            2
          const insetHeight =
            Number.parseFloat(panelStyle.paddingTop) +
            Number.parseFloat(panelStyle.paddingBottom) +
            2
          const card = body.parentElement as HTMLElement
          const height =
            measurePrinterFacts({
              card,
              width: Math.max(1, width - insetWidth),
              detailLevel,
              isCompact: true,
            }) + insetHeight
          measured.set(cacheKey, height)
          return height
        },
      }
      const next =
        (focusedKey
          ? chooseFocusedCompositionLayout({
              ...input,
              focusedKey,
            })
          : undefined) ?? chooseCompositionLayout(input)
      setCommitted((previous) =>
        previous?.revision === navigationRevision &&
        JSON.stringify(previous.layout) ===
          JSON.stringify(next)
          ? previous
          : { layout: next, revision: navigationRevision },
      )
    }
    if (!isVisible) {
      measure()
      return
    }
    const pending = { frame: 0, isDisposed: false }
    const schedule = () => {
      if (pending.isDisposed) return
      cancelAnimationFrame(pending.frame)
      pending.frame = requestAnimationFrame(measure)
    }
    const observer = new ResizeObserver(schedule)
    observer.observe(container)
    container.addEventListener("load", schedule, true)
    container.addEventListener(
      "loadedmetadata",
      schedule,
      true,
    )
    void document.fonts.ready.then(schedule)
    measure()
    return () => {
      pending.isDisposed = true
      cancelAnimationFrame(pending.frame)
      observer.disconnect()
      container.removeEventListener("load", schedule, true)
      container.removeEventListener(
        "loadedmetadata",
        schedule,
        true,
      )
    }
  }, [
    isVisible,
    mode,
    focusedKey,
    navigationRevision,
    JSON.stringify(panels),
    JSON.stringify(data),
  ])
  return {
    element,
    layout: committed?.layout,
    navigationRevision: committed?.revision ?? 0,
  }
}
