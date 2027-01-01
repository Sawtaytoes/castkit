import type { ServerHealthIssue } from "@castkit/sdk/serverHealth"
import { ICON_PATHS, Icon } from "../Icon.tsx"
import {
  CpuCard,
  CpuLine,
  getServerCpus,
  getServerLoad,
  hasThreadBlocks,
  LoadChart,
  LoadCount,
  type ServerHost,
  ThreadLegend,
} from "./ServerLoad.tsx"
import {
  getDisplayScale,
  useFittedUnit,
} from "./useFittedUnit.ts"
import "./serverLoad.css"

/** From this width the graph and both CPU cards stand side by side. */
export const SERVER_ALERTS_WIDE_WIDTH = 760
/** From this height, in design pixels, a narrow panel stacks the count and graph. */
const TALL_HEIGHT = 270
const MAX_LIST_ROWS = 4
/** Beside the CPU picture, other issues get at most this many lines. */
const MAX_EXTRA_ROWS = 2

/** Split the issues into the overloaded host, which gets a picture, and lines of text. */
export const selectServerAlerts = ({
  hosts,
  issues,
  isWatchIncluded,
}: {
  hosts: readonly ServerHost[]
  issues: readonly ServerHealthIssue[]
  isWatchIncluded: boolean
}) => {
  const included = issues.filter(
    (issue) =>
      isWatchIncluded || issue.level === "attention",
  )
  const overload = included.find(
    (issue) =>
      issue.category === "cpu" &&
      issue.level === "attention",
  )
  const overloadedHost = overload
    ? hosts.find((host) => host.id === overload.hostId)
    : undefined
  const isPictured = Boolean(
    overloadedHost && getServerLoad(overloadedHost),
  )
  const others = included.filter(
    (issue) => !isPictured || issue !== overload,
  )
  const rows = others.slice(
    0,
    isPictured ? MAX_EXTRA_ROWS : MAX_LIST_ROWS,
  )
  return {
    overloadedHost: isPictured ? overloadedHost : undefined,
    rows,
    hiddenCount: others.length - rows.length,
  }
}

/** The height the panel needs at a width, both in design pixels. */
export const getServerAlertsHeight = ({
  isPictured,
  rowCount,
  width,
}: {
  isPictured: boolean
  rowCount: number
  width: number
}) => {
  const rowHeight =
    width >= SERVER_ALERTS_WIDE_WIDTH ? 50 : 54
  return isPictured
    ? 170 + rowCount * rowHeight
    : Math.max(1, rowCount) * rowHeight
}

const LevelIcon = ({
  level,
}: {
  level: ServerHealthIssue["level"]
}) => (
  <span class="server-level" data-level={level}>
    <Icon path={ICON_PATHS.alertTriangle} size="100%" />
  </span>
)

/**
 * The servers that need attention now. An overloaded CPU is shown as a
 * picture: how much work waits, since when, and where each CPU is busy.
 */
export const ServerAlertsPanel = ({
  hosts,
  issues,
  isWatchIncluded,
  isInteractive,
  onSelectHost,
  onAcknowledge,
}: {
  hosts: readonly ServerHost[]
  issues: readonly ServerHealthIssue[]
  isWatchIncluded: boolean
  isInteractive: boolean
  onSelectHost: (hostId: string) => void
  onAcknowledge?: (issueKey: string) => void
}) => {
  const { overloadedHost, rows, hiddenCount } =
    selectServerAlerts({ hosts, issues, isWatchIncluded })
  const displayScale = getDisplayScale()
  const { element, width, height, unit } = useFittedUnit({
    getDesign: (size) => {
      const width = size.width / displayScale
      return {
        width:
          width >= SERVER_ALERTS_WIDE_WIDTH ? 964 : 290,
        height: getServerAlertsHeight({
          isPictured: overloadedHost !== undefined,
          rowCount: rows.length,
          width,
        }),
      }
    },
    maximum: 2.6,
  })
  const isWide =
    width / displayScale >= SERVER_ALERTS_WIDE_WIDTH
  // With room to spare, the count stands above a graph of the full width.
  const isTall = !isWide && height >= TALL_HEIGHT * unit
  const cpus = overloadedHost
    ? getServerCpus(overloadedHost)
    : []
  if (!overloadedHost && rows.length === 0) {
    return (
      <div class="servers-all-clear">
        <Icon path={ICON_PATHS.check} size="14px" />
        All reporting servers OK
      </div>
    )
  }
  return (
    <div
      ref={element}
      class="server-fit server-alerts"
      data-wide={String(isWide)}
      data-tall={String(isTall)}
      style={{ "--u": `${unit}px` }}
    >
      {overloadedHost ? (
        <section class="server-overload">
          <header>
            <LevelIcon level="attention" />
            <h2>
              {isWide
                ? `${overloadedHost.name} has more work than it can run`
                : `${overloadedHost.name} is overloaded`}
            </h2>
            {isWide && hasThreadBlocks(overloadedHost) ? (
              <ThreadLegend />
            ) : null}
          </header>
          <div class="server-overload-body">
            <LoadCount
              host={overloadedHost}
              hasCapacityText
            />
            <LoadChart
              host={overloadedHost}
              unit={unit}
              isPlain={!isWide}
            />
            {isWide
              ? cpus.map((cpu) => (
                  <CpuCard
                    key={cpu.name}
                    cpu={cpu}
                    hasSmt={overloadedHost.hasSmt === true}
                  />
                ))
              : null}
          </div>
          {isWide
            ? null
            : cpus.map((cpu) => (
                <CpuLine key={cpu.name} cpu={cpu} />
              ))}
          {isInteractive ? (
            <button
              type="button"
              class="server-overlay-button"
              aria-label={`Show ${overloadedHost.name} details`}
              onClick={() =>
                onSelectHost(overloadedHost.id)
              }
            />
          ) : null}
        </section>
      ) : null}
      {rows.map((issue, index) => {
        const { acknowledgement } = issue
        return (
          <div
            key={`${issue.hostId}:${issue.category}:${index}`}
            class="server-issue"
          >
            <LevelIcon level={issue.level} />
            <span class="server-issue-text">
              <b>{issue.summary}</b>
              <span class="server-dim">{issue.detail}</span>
            </span>
            {hiddenCount > 0 &&
            index === rows.length - 1 ? (
              <span class="server-dim">
                +{hiddenCount} more
              </span>
            ) : null}
            {isInteractive ? (
              <button
                type="button"
                class="server-overlay-button"
                aria-label={`Show ${issue.hostName} details: ${issue.summary}`}
                onClick={() => onSelectHost(issue.hostId)}
              />
            ) : null}
            {isInteractive &&
            acknowledgement &&
            onAcknowledge ? (
              <button
                type="button"
                class="server-button"
                data-castkit-target={`server-issue:${acknowledgement.key}:${acknowledgement.value}`}
                aria-label={`Got it: ${issue.summary}`}
                onClick={() =>
                  onAcknowledge(acknowledgement.key)
                }
              >
                Got it
              </button>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
