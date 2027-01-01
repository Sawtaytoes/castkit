import {
  type EvaluatedServerHost,
  getServiceMemoryPercent,
  type ServerHealthThresholds,
} from "@castkit/sdk/serverHealth"
import { ICON_PATHS, Icon } from "../Icon.tsx"
import {
  CapacityBar,
  CpuCard,
  getServerCpus,
  getServerLoad,
  hasThreadBlocks,
  LoadChart,
  LoadCount,
  Meter,
  type ServerHost,
  ThreadLegend,
} from "./ServerLoad.tsx"
import { useFittedUnit } from "./useFittedUnit.ts"
import "./serverLoad.css"

/** Narrower than this, the sections stack and the page may scroll. */
const PAGE_WIDTH = 700
/** From this shape, three columns use an ultrawide screen better than rows. */
const ULTRAWIDE_RATIO = 2.1
const MAX_STORAGE_ROWS = 5
const MAX_NOTES = 3
/** As many names as stay readable in one row. */
const TABS_PER_PAGE = 5

const getHeading = ({
  host,
  evaluated,
}: {
  host: ServerHost
  evaluated: EvaluatedServerHost
}) => {
  const [issue] = evaluated.issues
  if (!issue) return { title: host.name }
  return issue.category === "cpu" &&
    getServerLoad(host)?.isOver
    ? // The count and the graph below say the rest.
      {
        title: `${host.name} has more work than it can run`,
      }
    : { title: issue.summary, detail: issue.detail }
}

const getFreeText = (detail?: string) => {
  // "279.8 of 310.3 TiB" says how much is used; the room left is the useful part.
  const match = /^([\d.]+) of ([\d.]+) ([KMGTP]i?B)$/.exec(
    detail ?? "",
  )
  return match
    ? `${(Number(match[2]) - Number(match[1])).toFixed(1)} ${match[3]} free`
    : detail
}

const StorageCard = ({
  host,
  thresholds,
}: {
  host: ServerHost
  thresholds: ServerHealthThresholds
}) => {
  const toneOf = (percent: number, isHealthy = true) =>
    !isHealthy ||
    percent >= thresholds.storageAttentionPercent
      ? "attention"
      : percent >= thresholds.storageWatchPercent
        ? "watch"
        : "storage"
  const isPoolHealthy = (
    pool: NonNullable<ServerHost["pools"]>[number],
  ) =>
    pool.isHealthy !== false &&
    (pool.diskErrors ?? 0) === 0 &&
    (!pool.statusText?.trim() ||
      pool.statusText.trim().toUpperCase() === "ONLINE")
  const all = (host.pools ?? [])
    .map((pool) => ({
      name: pool.name,
      percent: pool.usedPercent,
      tone: toneOf(pool.usedPercent, isPoolHealthy(pool)),
      note: isPoolHealthy(pool)
        ? pool.isScrubOverdue
          ? "scrub overdue"
          : getFreeText(pool.detailText)
        : (pool.diskErrors ?? 0) > 0
          ? `${pool.diskErrors} disk errors`
          : pool.statusText?.trim() || "degraded",
    }))
    .concat(
      host.diskPercent === undefined
        ? []
        : [
            {
              name: "Disk",
              percent: host.diskPercent,
              tone: toneOf(host.diskPercent),
              note: undefined,
            },
          ],
    )
    .toSorted(
      (left, right) =>
        Number(right.tone === "attention") -
          Number(left.tone === "attention") ||
        right.percent - left.percent,
    )
  const rows = all.slice(0, MAX_STORAGE_ROWS)
  if (!rows.length) return null
  return (
    <section
      class="server-card server-storage"
      aria-label="Storage"
    >
      <header>
        <b>Storage</b>
        {all.length > rows.length ? (
          <span class="server-dim">
            +{all.length - rows.length} more
          </span>
        ) : null}
      </header>
      {rows.map((row) => (
        <div key={row.name} class="server-storage-row">
          <span>{row.name}</span>
          <Meter
            percent={row.percent}
            tone={
              row.tone as "storage" | "watch" | "attention"
            }
          />
          <b>{Math.round(row.percent)}%</b>
          <span class="server-dim">{row.note}</span>
        </div>
      ))}
    </section>
  )
}

const StatsCard = ({
  host,
  hasCpuTemperatures,
  hasCpuMemory,
}: {
  host: ServerHost
  hasCpuTemperatures: boolean
  hasCpuMemory: boolean
}) => {
  const watts = host.power?.watts
  const memoryPercent = getServiceMemoryPercent(host.memory)
  const stats = [
    typeof watts === "number"
      ? {
          label: host.power?.isEstimated
            ? "Power, estimated"
            : "Power",
          value: Math.round(watts).toLocaleString("en-US"),
          unit: "W",
        }
      : undefined,
    !hasCpuMemory && memoryPercent !== undefined
      ? {
          label: "Memory used",
          value: `${Math.round(memoryPercent)}`,
          unit: "%",
        }
      : undefined,
    host.memory?.cacheGiB !== undefined
      ? {
          label: "File cache",
          value: `${Math.round(host.memory.cacheGiB)}`,
          unit: "GiB",
        }
      : undefined,
    !hasCpuTemperatures && host.temperatureC !== undefined
      ? {
          label: "CPU temperature",
          value: `${Math.round(host.temperatureC)}`,
          unit: "°C",
        }
      : undefined,
    (host.memory?.swapUsedGiB ?? 0) > 0
      ? {
          label: "Swap in use",
          value: `${host.memory?.swapUsedGiB?.toFixed(1)}`,
          unit: "GiB",
        }
      : undefined,
  ].filter((stat) => stat !== undefined)
  if (!stats.length) return null
  return (
    <section
      class="server-card server-stats"
      aria-label="Other readings"
    >
      {stats.map((stat) => (
        <div key={stat.label}>
          <span class="server-dim">{stat.label}</span>
          <strong>
            {stat.value}
            <small>{stat.unit}</small>
          </strong>
        </div>
      ))}
    </section>
  )
}

const NotesCard = ({
  host,
  evaluated,
}: {
  host: ServerHost
  evaluated: EvaluatedServerHost
}) => {
  // The title already names the first issue.
  const notes = [
    ...evaluated.issues.slice(1).map((issue) => ({
      level: issue.level as string,
      text: `${issue.summary}. ${issue.detail}`,
    })),
    ...(host.alerts?.items ?? []).map((item) => ({
      level:
        item.level === "critical"
          ? "attention"
          : item.level === "warning"
            ? "watch"
            : "info",
      text: item.message,
    })),
    ...(host.notReportingReason
      ? [{ level: "info", text: host.notReportingReason }]
      : []),
  ]
  const visible = notes.slice(0, MAX_NOTES)
  if (!visible.length) return null
  return (
    <section
      class="server-card server-notes"
      aria-label="Alerts"
    >
      <header>
        <b>Alerts</b>
        {notes.length > visible.length ? (
          <span class="server-dim">
            +{notes.length - visible.length} more
          </span>
        ) : null}
      </header>
      <ul>
        {visible.map((note, index) => (
          <li key={index}>
            <span
              class="server-level"
              data-level={note.level}
            >
              <Icon
                path={
                  note.level === "info"
                    ? ICON_PATHS.alertCircle
                    : ICON_PATHS.alertTriangle
                }
                size="100%"
              />
            </span>
            <span title={note.text}>{note.text}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** One server on one page: everything fits the display, so nothing scrolls. */
export const ServerFocusView = ({
  host,
  alertingHosts,
  evaluated,
  thresholds,
  onSelectHost,
  onBack,
}: {
  host: ServerHost
  alertingHosts: readonly ServerHost[]
  evaluated: EvaluatedServerHost
  thresholds: ServerHealthThresholds
  onSelectHost: (hostId: string) => void
  onBack: () => void
}) => {
  const { element, width, height, unit } = useFittedUnit({
    getDesign: (size) =>
      size.width / size.height >= ULTRAWIDE_RATIO
        ? { width: 1400, height: 572 }
        : { width: 964, height: 560 },
    minimum: 0.7,
  })
  const shape =
    width < PAGE_WIDTH
      ? "page"
      : width / height >= ULTRAWIDE_RATIO
        ? "ultrawide"
        : "screen"
  const cpus = getServerCpus(host)
  const heading = getHeading({ host, evaluated })
  const hasLoad = getServerLoad(host) !== undefined
  const level = evaluated.issues[0]?.level
  const tabHosts =
    alertingHosts.length > 1 ||
    alertingHosts.some((item) => item.id !== host.id)
      ? alertingHosts
      : []
  // Nothing scrolls, so more servers than fit are reached page by page.
  const tabPage = Math.floor(
    Math.max(
      0,
      tabHosts.findIndex((item) => item.id === host.id),
    ) / TABS_PER_PAGE,
  )
  const visibleTabs = tabHosts.slice(
    tabPage * TABS_PER_PAGE,
    (tabPage + 1) * TABS_PER_PAGE,
  )
  const nextPageHost =
    tabHosts[(tabPage + 1) * TABS_PER_PAGE] ?? tabHosts[0]
  return (
    <div
      ref={element}
      class="server-fit server-focus"
      data-shape={shape}
      style={{
        "--u": `${shape === "page" ? 1 : unit}px`,
      }}
    >
      <header class="server-focus-head">
        <button
          type="button"
          class="server-button"
          onClick={onBack}
        >
          <Icon
            path={ICON_PATHS.chevronLeft}
            size="1.1em"
          />
          Back
        </button>
        {level ? (
          <span class="server-level" data-level={level}>
            <Icon
              path={ICON_PATHS.alertTriangle}
              size="100%"
            />
          </span>
        ) : null}
        <h2>{heading.title}</h2>
        {heading.detail ? (
          <span class="server-focus-detail server-dim">
            {heading.detail}
          </span>
        ) : null}
        {hasThreadBlocks(host) ? <ThreadLegend /> : null}
      </header>
      {tabHosts.length ? (
        <nav
          class="server-tabs"
          aria-label="Servers that need attention"
        >
          {visibleTabs.map((item) => (
            <button
              key={item.id}
              type="button"
              class="server-button"
              aria-pressed={item.id === host.id}
              onClick={() => onSelectHost(item.id)}
            >
              <span class="server-tab-name">
                {item.name}
              </span>
            </button>
          ))}
          {nextPageHost &&
          tabHosts.length > visibleTabs.length ? (
            <button
              type="button"
              class="server-button server-more-tabs"
              aria-label={`Show other servers that need attention, starting with ${nextPageHost.name}`}
              onClick={() => onSelectHost(nextPageHost.id)}
            >
              {tabHosts.length - visibleTabs.length} more
              <Icon
                path={ICON_PATHS.chevronRight}
                size="1.1em"
              />
            </button>
          ) : null}
        </nav>
      ) : null}
      <div class="server-focus-body">
        {hasLoad ? (
          <section
            class="server-focus-load"
            aria-label="Work waiting for the CPUs"
          >
            <div>
              <LoadCount host={host} />
              <CapacityBar host={host} />
            </div>
            <LoadChart
              host={host}
              unit={
                shape === "ultrawide"
                  ? unit * 1.15
                  : shape === "page"
                    ? 1
                    : unit
              }
            />
          </section>
        ) : null}
        {cpus.length ? (
          <div class="server-focus-cpus">
            {cpus.map((cpu) => (
              <CpuCard
                key={cpu.name}
                cpu={cpu}
                hasSmt={host.hasSmt === true}
                isTall={shape === "ultrawide"}
                hasMemory
              />
            ))}
          </div>
        ) : null}
        <div class="server-focus-rest">
          <StorageCard
            host={host}
            thresholds={thresholds}
          />
          <NotesCard host={host} evaluated={evaluated} />
          <StatsCard
            host={host}
            hasCpuTemperatures={cpus.some(
              (cpu) => cpu.temperatureC !== undefined,
            )}
            hasCpuMemory={cpus.some(
              (cpu) => cpu.memoryTotalGiB !== undefined,
            )}
          />
        </div>
      </div>
    </div>
  )
}
