import type { ContractData } from "@castkit/sdk/contracts"
import { getRunningKids } from "@castkit/sdk/kidsPointsScan"
import { createPortal } from "preact/compat"
import {
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "preact/hooks"
import { formatNumber } from "../formatters.ts"
import { CompositionNavigation } from "./CompositionNavigation.ts"
import { useCompositionVisibility } from "./CompositionVisibility.ts"
import { useDisplayProperties } from "./displayProperties.ts"
import { KidOpenButton } from "./KidOpenButton.tsx"
import { KidTasksToday } from "./KidTasksToday.tsx"
import {
  ALL_CHILDREN_COMPACT_ROW_HEIGHT,
  ALL_CHILDREN_FINISHING_ROW_HEIGHTS,
  ALL_CHILDREN_ROW_HEIGHT,
  formatClockTime,
  formatPointsDelta,
  getConfettiPieces,
  getGoalPercent,
  getIsScanShowing,
  getKidRowContent,
  getKidsPointsLayout,
  getScanKey,
  getScanMotion,
  getScanText,
  getStarBurst,
  KIDS_POINTS_COMPACT_GAP,
  readScanSeconds,
  type ScanMotion,
} from "./kidsPointsLayout.ts"

type KidsPointsData = ContractData["kids-points.v1"]
type KidEntry = KidsPointsData["kids"][number]
type KidScan = NonNullable<KidsPointsData["lastScan"]>

/*
 * The child's identity color is a stripe and a bar fill, never type: the
 * household's colors are chosen to match printed cards, and a pale green or a
 * light gray name is unreadable on a light scheme. A child with no color
 * takes the accent.
 */
const kidStyle = (kid: KidEntry) =>
  kid.color ? { "--kid-color": kid.color } : undefined

const formatPoints = (points: number) =>
  formatNumber(points)

/**
 * What a scan did to one child's card: nothing, or a motion from the total
 * before the scan to the total after it. Only an instant panel moves; every
 * other panel draws the result the motion ends on.
 */
type CardMotion = {
  motion: ScanMotion
  key: string
  points: number
}

const getCardMotion = ({
  kid,
  scan,
  isAnimated,
}: {
  kid: KidEntry
  scan: KidScan | undefined
  isAnimated: boolean
}): CardMotion | undefined => {
  if (!scan || !isAnimated) {
    return undefined
  }
  const motion = getScanMotion({ kid, scan })
  return motion === "none"
    ? undefined
    : { motion, key: getScanKey(scan), points: scan.points }
}

const GoalBar = ({
  kid,
  cardMotion,
}: {
  kid: KidEntry
  cardMotion?: CardMotion
}) => {
  const percent = getGoalPercent(kid)
  const before = cardMotion
    ? getGoalPercent({
        ...kid,
        pointsToday: kid.pointsToday - cardMotion.points,
      })
    : undefined
  return percent === undefined ? null : (
    <div
      class="kids-points-bar"
      role="progressbar"
      aria-label={`${kid.name} progress toward today's goal`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
    >
      <div
        key={cardMotion?.key}
        class="kids-points-bar-fill"
        data-motion={cardMotion ? "grow" : undefined}
        style={{
          width: `${percent}%`,
          ...(before === undefined
            ? {}
            : { "--bar-from": `${before}%` }),
        }}
      />
    </div>
  )
}

const CONFETTI_PIECES = getConfettiPieces(36)
const STAR_BURST = getStarBurst(10)

const Confetti = () => (
  <span class="kids-points-confetti" aria-hidden="true">
    {CONFETTI_PIECES.map((piece) => (
      <i
        key={`${piece.x}:${piece.y}`}
        data-round={piece.isRound ? "true" : "false"}
        style={{
          "--x": `${piece.x}cqmin`,
          "--y": `${piece.y}cqmin`,
          "--fall": `${piece.fall}cqmin`,
          "--spin": `${piece.spin}deg`,
          "--delay": `${piece.delayMilliseconds}ms`,
          "--color": piece.color,
        }}
      />
    ))}
  </span>
)

const Stars = () => (
  <span class="kids-points-stars" aria-hidden="true">
    {STAR_BURST.map((star) => (
      <i
        key={`${star.x}:${star.y}`}
        style={{
          "--x": `${star.x}cqmin`,
          "--y": `${star.y}cqmin`,
          "--delay": `${star.delayMilliseconds}ms`,
        }}
      />
    ))}
  </span>
)

/**
 * The total, and on an instant panel the scan merging into it: the points
 * drop into the old total, the two squash together, and the new total
 * bounces out. Reaching the goal throws confetti; a scan after the goal
 * flips the total inside a ring of stars.
 */
const TotalNumber = ({
  kid,
  cardMotion,
}: {
  kid: KidEntry
  cardMotion?: CardMotion
}) =>
  cardMotion ? (
    <span
      key={cardMotion.key}
      class="kids-points-number"
      data-motion={cardMotion.motion}
    >
      <strong
        class="kids-points-number-before"
        aria-hidden="true"
      >
        {formatPoints(kid.pointsToday - cardMotion.points)}
      </strong>
      <strong class="kids-points-number-after">
        {formatPoints(kid.pointsToday)}
      </strong>
      <span class="kids-points-chip" aria-hidden="true">
        {formatPointsDelta(cardMotion.points)}
      </span>
      {cardMotion.motion === "goal" ? <Confetti /> : null}
      {cardMotion.motion === "bonus" ? <Stars /> : null}
    </span>
  ) : (
    <strong>{formatPoints(kid.pointsToday)}</strong>
  )

/** A running timer outranks the last card: it is what the child is doing now. */
const KidFootnote = ({ kid }: { kid: KidEntry }) =>
  kid.activeTask ? (
    <p class="kids-points-footnote">
      {kid.activeTask.name} since{" "}
      {formatClockTime(kid.activeTask.startedAtMs)}
    </p>
  ) : kid.lastTask ? (
    <p class="kids-points-footnote">Last: {kid.lastTask}</p>
  ) : null

/** A live countdown uses its saved start and target, never the minute announcement. */
const CountdownProgress = ({
  kid,
  now,
  isLive,
}: {
  kid: KidEntry
  now: number
  isLive: boolean
}) => {
  const task = kid.activeTask
  if (
    !task?.isCountdown ||
    task.goalMinutes === undefined
  ) {
    return null
  }
  const totalSeconds = task.goalMinutes * 60
  const elapsedSeconds = Math.min(
    totalSeconds,
    Math.max(0, (now - task.startedAtMs) / 1000),
  )
  const remainingSeconds = Math.max(
    0,
    totalSeconds - elapsedSeconds,
  )
  const formatDuration = (seconds: number) =>
    `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`
  return (
    <div class="kids-points-countdown">
      <p class="kids-points-countdown-name">{task.name}</p>
      {isLive ? (
        <>
          <div class="kids-points-countdown-times">
            <p>
              <strong>
                {formatDuration(
                  Math.ceil(remainingSeconds),
                )}
              </strong>
              <span>left</span>
            </p>
          </div>
          <div
            class="kids-points-bar"
            role="progressbar"
            aria-label={`${kid.name} ${task.name} timed progress`}
            aria-valuemin={0}
            aria-valuemax={totalSeconds}
            aria-valuenow={Math.floor(elapsedSeconds)}
            aria-valuetext={`${formatDuration(Math.ceil(remainingSeconds))} left`}
          >
            <div
              class="kids-points-bar-fill"
              style={{
                width: `${(elapsedSeconds / totalSeconds) * 100}%`,
              }}
            />
          </div>
        </>
      ) : (
        <p class="kids-points-footnote">
          {task.goalMinutes} min · ends{" "}
          {formatClockTime(
            task.startedAtMs + totalSeconds * 1000,
          )}
        </p>
      )}
    </div>
  )
}

/** Daily accumulated minutes lead; this scan's elapsed minutes are supporting detail. */
const CountUpProgress = ({
  kid,
  now,
  isLive,
}: {
  kid: KidEntry
  now: number
  isLive: boolean
}) => {
  const properties = useDisplayProperties()
  const hasLiveMinutes =
    isLive || properties.repaint === "fast"
  const task = kid.activeTask
  if (!task) return null
  const sessionMinutes = Math.floor(
    Math.max(0, now - task.startedAtMs) / 60_000,
  )
  const banked = task.bankedMinutes
  const total =
    banked === undefined
      ? sessionMinutes
      : Math.floor(banked) + sessionMinutes
  return (
    <div class="kids-points-countup">
      <p class="kids-points-countup-name">{task.name}</p>
      {hasLiveMinutes ? (
        <>
          <p class="kids-points-countup-total">
            <strong>{total}</strong>
            <span>
              {banked === undefined
                ? "min this session"
                : "min total"}
            </span>
          </p>
          {banked === undefined ? null : (
            <p class="kids-points-countup-session">
              {sessionMinutes} min this session
            </p>
          )}
        </>
      ) : (
        <>
          {banked === undefined ? null : (
            <p class="kids-points-countup-total">
              <strong>{Math.floor(banked)}</strong>
              <span>min before this session</span>
            </p>
          )}
          <p class="kids-points-countup-session">
            Started {formatClockTime(task.startedAtMs)}
          </p>
        </>
      )}
    </div>
  )
}

/** Countdown deadlines and count-up daily totals share the same session lifetime. */
const TimerProgress = (input: {
  kid: KidEntry
  now: number
  isLive: boolean
}) =>
  input.kid.activeTask?.isCountdown ? (
    <CountdownProgress {...input} />
  ) : (
    <CountUpProgress {...input} />
  )

const ScanBanner = ({ scan }: { scan: KidScan }) => {
  const text = getScanText(scan)
  return (
    <div
      class="kids-points-scan"
      data-result={scan.result}
      role="status"
    >
      <strong class="kids-points-scan-headline">
        {text.headline}
      </strong>
      {text.detail ? (
        <span class="kids-points-scan-detail">
          {text.detail}
        </span>
      ) : null}
    </div>
  )
}

const KidTotal = ({
  kid,
  cardMotion,
  isInline = false,
}: {
  kid: KidEntry
  cardMotion?: CardMotion
  isInline?: boolean
}) => (
  <p class="kids-points-total">
    <TotalNumber kid={kid} cardMotion={cardMotion} />
    <span class="kids-points-total-label">
      {kid.goal === undefined
        ? "today"
        : isInline
          ? `/ ${formatPoints(kid.goal)}`
          : `of ${formatPoints(kid.goal)} today`}
    </span>
  </p>
)

const GoalReached = ({
  kid,
  cardMotion,
}: {
  kid: KidEntry
  cardMotion?: CardMotion
}) =>
  kid.goal !== undefined && kid.pointsToday >= kid.goal ? (
    <p
      key={cardMotion?.key}
      class="kids-points-goal-reached"
      data-motion={cardMotion?.motion}
    >
      Goal reached
    </p>
  ) : null

const KidCard = ({
  kid,
  onSelect,
  scan,
  isDimmed,
  isAnimated,
  now,
  isLive,
  isStacked,
  isTimerShowing,
}: {
  now: number
  isLive: boolean
  isStacked: boolean
  isTimerShowing: boolean
  kid: KidEntry
  onSelect?: (id: string) => void
  scan: KidScan | undefined
  isDimmed: boolean
  isAnimated: boolean
}) => {
  const cardMotion = getCardMotion({
    kid,
    scan,
    isAnimated,
  })
  return (
    <article
      class="kids-points-card"
      style={kidStyle(kid)}
      data-scanned={scan ? "true" : "false"}
      data-dimmed={isDimmed ? "true" : "false"}
      data-goal-reached={
        kid.goal !== undefined &&
        kid.pointsToday >= kid.goal
          ? "true"
          : "false"
      }
    >
      <KidOpenButton kid={kid} onSelect={onSelect} />
      {isStacked ? (
        <div class="kids-points-card-head">
          <h3>{kid.name}</h3>
          <KidTotal
            kid={kid}
            cardMotion={cardMotion}
            isInline
          />
        </div>
      ) : (
        <h3>{kid.name}</h3>
      )}
      {(isTimerShowing || kid.activeTask?.isCountdown) &&
      (!scan ||
        scan.result === "started" ||
        scan.result === "progress") ? (
        <>
          <TimerProgress
            kid={kid}
            now={now}
            isLive={isLive}
          />
          {isStacked ||
          kid.activeTask?.isCountdown ? null : (
            <p class="kids-points-activity-total">
              <strong>
                {formatPoints(kid.pointsToday)}
              </strong>
              <span>points today</span>
            </p>
          )}
        </>
      ) : (
        <>
          {scan ? <ScanBanner scan={scan} /> : null}
          {isStacked ? null : (
            <KidTotal kid={kid} cardMotion={cardMotion} />
          )}
          <GoalBar kid={kid} cardMotion={cardMotion} />
          <GoalReached kid={kid} cardMotion={cardMotion} />
          <KidFootnote kid={kid} />
        </>
      )}
    </article>
  )
}

/**
 * The whole panel for the child who just scanned. On an instant panel that
 * earned points the total is the hero, because the motion happens there;
 * everywhere else the scan's own line leads, as the result a slow panel can
 * hold.
 */
const KidFocus = ({
  kid,
  onSelect,
  scan,
  isAnimated,
}: {
  kid: KidEntry
  onSelect?: (id: string) => void
  scan: KidScan
  isAnimated: boolean
}) => {
  const cardMotion = getCardMotion({
    kid,
    scan,
    isAnimated,
  })
  return (
    <article
      class="kids-points-focus"
      style={kidStyle(kid)}
      data-motion={cardMotion?.motion}
    >
      <KidOpenButton kid={kid} onSelect={onSelect} />
      <h3>{kid.name}</h3>
      {cardMotion ? null : <ScanBanner scan={scan} />}
      <KidTotal kid={kid} cardMotion={cardMotion} />
      <GoalBar kid={kid} cardMotion={cardMotion} />
      {cardMotion ? (
        <>
          <GoalReached kid={kid} cardMotion={cardMotion} />
          <ScanBanner scan={scan} />
        </>
      ) : null}
    </article>
  )
}

const CompactActivity = ({
  kid,
  now,
  isLive,
  hasAccumulatedMinutes = false,
}: {
  kid: KidEntry
  now: number
  isLive: boolean
  hasAccumulatedMinutes?: boolean
}) => {
  const task = kid.activeTask
  if (!task) return null
  const elapsed = Math.max(
    0,
    (now - task.startedAtMs) / 1000,
  )
  const isCountdown =
    task.isCountdown === true &&
    task.goalMinutes !== undefined
  const seconds = isCountdown
    ? Math.max(0, (task.goalMinutes ?? 0) * 60 - elapsed)
    : elapsed
  const rounded = isCountdown
    ? Math.ceil(seconds)
    : Math.floor(seconds)
  const duration = isLive
    ? `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, "0")}`
    : `${isCountdown ? Math.ceil(seconds / 60) : Math.floor(seconds / 60)} min`
  const isDailyTotal =
    hasAccumulatedMinutes &&
    !isCountdown &&
    task.bankedMinutes !== undefined
  return (
    <p class="kids-points-footnote">
      {task.name} ·{" "}
      {isDailyTotal
        ? `${Math.floor(task.bankedMinutes ?? 0) + Math.floor(elapsed / 60)} min total`
        : `${duration} ${isCountdown ? "left" : "elapsed"}`}
    </p>
  )
}

const KidRow = ({
  kid,
  onSelect,
  now,
  isLive = false,
  scan,
  isTimerShowing = false,
}: {
  kid: KidEntry
  onSelect?: (id: string) => void
  isTimerShowing?: boolean
  now?: number
  isLive?: boolean
  scan?: KidScan
}) => (
  <article class="kids-points-row" style={kidStyle(kid)}>
    <KidOpenButton kid={kid} onSelect={onSelect} />
    <div class="kids-points-row-head">
      <h3>{kid.name}</h3>
      <span class="kids-points-row-total">
        <strong>{formatPoints(kid.pointsToday)}</strong>
        {kid.goal === undefined ? null : (
          <span>{` / ${formatPoints(kid.goal)}`}</span>
        )}
      </span>
    </div>
    {now !== undefined &&
    ["timer", "banked-timer"].includes(
      getKidRowContent({ kid, scan, isTimerShowing }),
    ) ? (
      <TimerProgress kid={kid} now={now} isLive={isLive} />
    ) : (
      <>
        {scan ? null : <GoalBar kid={kid} />}
        {now === undefined || scan ? null : (
          <CompactActivity
            kid={kid}
            now={now}
            isLive={isLive}
          />
        )}
        {scan ? <ScanBanner scan={scan} /> : null}
      </>
    )}
  </article>
)

/** Page through overflow rows on tap, while a drag stays a scroll or swipe gesture. */
const OverflowPageButton = ({
  label,
  pageIndex,
  onAdvance,
}: {
  label: string
  pageIndex: number
  onAdvance: () => void
}) => {
  const contact = useRef({
    startX: 0,
    startY: 0,
    hasMoved: false,
  })
  return (
    <button
      type="button"
      class="kids-points-overflow kids-points-overflow-button"
      data-castkit-target={`kids-points-overflow:${pageIndex}`}
      onPointerDown={(event) => {
        contact.current = {
          startX: event.clientX,
          startY: event.clientY,
          hasMoved: false,
        }
      }}
      onPointerMove={(event) => {
        if (
          Math.max(
            Math.abs(
              event.clientX - contact.current.startX,
            ),
            Math.abs(
              event.clientY - contact.current.startY,
            ),
          ) > 8
        ) {
          contact.current.hasMoved = true
        }
      }}
      onPointerCancel={() => {
        contact.current.hasMoved = true
      }}
      onKeyDown={() => {
        contact.current.hasMoved = false
      }}
      onClick={() => {
        if (!contact.current.hasMoved) {
          onAdvance()
        }
      }}
    >
      {label}
    </button>
  )
}

/**
 * Each child's points today, from any source that speaks `kids-points.v1`.
 *
 * A panel wide enough for every child side by side is a board, and a card
 * scan marks that child's card and dims the rest, so the room still sees the
 * whole family. A smaller panel is rows; a scan there gives the whole panel to
 * the child who scanned, since one child's result is what the room is waiting
 * to see. An instant panel animates the points into the total; a fast or slow
 * panel draws the points and the new total; a super-slow panel, too slow to
 * draw a short result, never shows one.
 */
export const KidsPointsView = ({
  data,
  now,
  settings,
}: {
  data: KidsPointsData
  now: number
  settings?: Record<string, unknown>
}) => {
  const properties = useDisplayProperties()
  const element = useRef<HTMLDivElement>(null)
  const [selectedKidId, setSelectedKidId] = useState<
    string | undefined
  >()
  const [overflowPageIndex, setOverflowPageIndex] =
    useState(0)
  const navigation = useContext(CompositionNavigation)
  const selectKid = (id: string | undefined) => {
    const update = () => setSelectedKidId(id)
    if (navigation)
      navigation.navigate(update, id !== undefined)
    else update()
  }
  const onSelect = properties.isInteractive
    ? selectKid
    : undefined
  const selectedKid = properties.isInteractive
    ? data.kids.find((kid) => kid.id === selectedKidId)
    : undefined
  useLayoutEffect(() => {
    if (navigation?.isDetailFocused === false) {
      setSelectedKidId(undefined)
    }
  }, [navigation?.isDetailFocused])
  const releaseFocus = useRef(navigation?.release)
  releaseFocus.current = navigation?.release
  useLayoutEffect(() => {
    if (!selectedKid) releaseFocus.current?.()
  }, [selectedKid?.id])
  useLayoutEffect(() => () => releaseFocus.current?.(), [])
  const isVisible = useCompositionVisibility()
  useLayoutEffect(() => {
    if (!isVisible) {
      setSelectedKidId(undefined)
      setOverflowPageIndex(0)
    }
  }, [isVisible])
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const root = element.current
    if (!root) {
      return
    }
    const measure = () => {
      const next = {
        width: root.clientWidth,
        height: root.clientHeight,
      }
      setSize((previous) =>
        previous.width === next.width &&
        previous.height === next.height
          ? previous
          : next,
      )
    }
    measure()
    if (!isVisible) return
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    return () => observer.disconnect()
  }, [isVisible])
  /*
   * A child's task list reads top to bottom. A summary strip is a short row,
   * so a child opened from it takes the whole composition instead.
   */
  const [overlayHost, setOverlayHost] = useState<
    HTMLElement | undefined
  >()
  useLayoutEffect(() => {
    setOverlayHost(
      element.current?.closest<HTMLElement>(
        ".platform-layout",
      ) ?? undefined,
    )
  }, [])
  /*
   * A new scan turns to the page holding the child who scanned, so a tap on
   * the overflow control never hides that child's feedback. The render below
   * records that page once the layout is known.
   */
  const scannedKidPage = useRef<number | undefined>(
    undefined,
  )
  const lastScanAtMs = data.lastScan?.atMs
  const lastScanKidId = data.lastScan?.kidId
  useLayoutEffect(() => {
    if (
      lastScanAtMs === undefined ||
      lastScanKidId === undefined ||
      scannedKidPage.current === undefined
    ) {
      return
    }
    setOverflowPageIndex(scannedKidPage.current)
  }, [lastScanAtMs, lastScanKidId])
  const colorMode =
    properties.properties?.colorMode ?? "full"
  if (data.kids.length === 0) {
    return (
      <div class="platform-empty">
        <h2>No points yet</h2>
        <p>
          Children appear once the points service publishes
          them.
        </p>
      </div>
    )
  }
  const isScanShowing = getIsScanShowing({
    lastScan: data.lastScan,
    now,
    scanSeconds: readScanSeconds(settings),
    repaint: properties.repaint,
  })
  const isAnimated = properties.repaint === "instant"
  const isLive = properties.repaint === "instant"
  const runningKids = getRunningKids({ data, now })
  const runningKid = runningKids[0]
  const scan =
    isScanShowing || runningKid ? data.lastScan : undefined
  const scannedKid = scan
    ? data.kids.find((kid) => kid.id === scan.kidId)
    : undefined
  const firstKid = data.kids[0]
  const kidsToMeasure = properties.isInteractive
    ? data.kids
    : firstKid
      ? [firstKid]
      : []
  const finishingRowHeight =
    kidsToMeasure.length > 0
      ? Math.max(
          ...kidsToMeasure.map(
            (kid) =>
              ALL_CHILDREN_FINISHING_ROW_HEIGHTS[
                getKidRowContent({
                  kid,
                  scan:
                    scan?.kidId === kid.id
                      ? scan
                      : undefined,
                  isTimerShowing: runningKids.some(
                    (running) => running.id === kid.id,
                  ),
                })
              ],
          ),
        )
      : ALL_CHILDREN_ROW_HEIGHT
  const layout = getKidsPointsLayout({
    ...size,
    kidCount: data.kids.length,
    ...(settings?.isAllChildrenVisible === true && firstKid
      ? {
          minimumRowHeight: ALL_CHILDREN_ROW_HEIGHT,
          finishingRowHeight,
          compactRowHeight: ALL_CHILDREN_COMPACT_ROW_HEIGHT,
          compactGap: KIDS_POINTS_COMPACT_GAP,
        }
      : {}),
  })
  const pageCount =
    layout.rowCount > 0 &&
    layout.rowCount < data.kids.length
      ? Math.ceil(data.kids.length / layout.rowCount)
      : 1
  const scannedKidIndex =
    isScanShowing && data.lastScan
      ? data.kids.findIndex(
          (kid) => kid.id === data.lastScan?.kidId,
        )
      : -1
  scannedKidPage.current =
    pageCount > 1 && scannedKidIndex >= 0
      ? Math.floor(scannedKidIndex / layout.rowCount)
      : undefined
  const activePageIndex =
    pageCount > 1 ? overflowPageIndex % pageCount : 0
  const pageStart = activePageIndex * layout.rowCount
  const visibleRowKids =
    layout.rowCount > 0
      ? data.kids.slice(
          pageStart,
          pageStart + layout.rowCount,
        )
      : []
  const remainingAfterPage =
    data.kids.length - (pageStart + visibleRowKids.length)
  const overflowLabel =
    layout.rowCount === 0
      ? `${data.kids.length} more`
      : remainingAfterPage > 0
        ? `${remainingAfterPage} more`
        : "Show first"
  const overflowControl =
    layout.rowCount < data.kids.length ? (
      properties.isInteractive && layout.rowCount > 0 ? (
        <OverflowPageButton
          label={overflowLabel}
          pageIndex={activePageIndex}
          onAdvance={() => {
            setOverflowPageIndex(
              (previous) => (previous + 1) % pageCount,
            )
          }}
        />
      ) : (
        <p class="kids-points-overflow">
          {data.kids.length - layout.rowCount} more
        </p>
      )
    ) : null
  const isDetailOverlaid =
    selectedKid !== undefined &&
    navigation === undefined &&
    settings?.isCompactSummary === true &&
    overlayHost !== undefined
  const animated =
    properties.repaint === "instant" ||
    properties.repaint === "fast"
      ? "true"
      : "false"
  const content =
    selectedKid && !isDetailOverlaid ? (
      <KidTasksToday
        kid={selectedKid}
        now={now}
        onBack={() => selectKid(undefined)}
      />
    ) : settings?.isCompactSummary === true ? (
      <div class="kids-points-summary">
        {data.kids.map((kid) => {
          const isRunning = runningKids.some(
            (running) => running.id === kid.id,
          )
          return (
            <article
              key={kid.id}
              class="kids-points-summary-child"
              style={kidStyle(kid)}
              data-running={String(isRunning)}
              aria-label={`${kid.name}: ${formatPoints(kid.pointsToday)} points today`}
            >
              <KidOpenButton
                kid={kid}
                onSelect={onSelect}
              />
              <div class="kids-points-summary-values">
                <h3 title={kid.name}>
                  <span class="kids-points-summary-name">
                    {kid.name}
                  </span>
                  <span
                    class="kids-points-summary-initial"
                    aria-hidden="true"
                  >
                    {Array.from(kid.name)[0]}
                  </span>
                </h3>
                <strong>
                  {formatPoints(kid.pointsToday)}
                </strong>
                {kid.goal === undefined ? null : (
                  <span class="kids-points-summary-goal">
                    {`/ ${formatPoints(kid.goal)}`}
                  </span>
                )}
              </div>
              <GoalBar kid={kid} />
              {isRunning ? (
                <CompactActivity
                  kid={kid}
                  now={now}
                  isLive={isLive}
                  hasAccumulatedMinutes
                />
              ) : null}
            </article>
          )
        })}
      </div>
    ) : settings?.isTotalsOnly === true ? (
      <div class="kids-points-simple-totals">
        {data.kids.map((kid) => (
          <article
            key={kid.id}
            class="kids-points-simple-row"
          >
            <KidOpenButton kid={kid} onSelect={onSelect} />
            <h3 title={kid.name}>
              {settings.nameStyle === "initial"
                ? Array.from(kid.name)[0]
                : kid.name}
            </h3>
            <strong>{formatPoints(kid.pointsToday)}</strong>
          </article>
        ))}
      </div>
    ) : layout.isBoard ? (
      <div
        class="kids-points-board"
        data-stacked={
          layout.columnCount < data.kids.length
            ? "true"
            : "false"
        }
        style={{
          gridTemplateColumns: `repeat(${layout.columnCount}, minmax(0, 1fr))`,
        }}
      >
        {data.kids.map((kid) => (
          <KidCard
            onSelect={onSelect}
            key={kid.id}
            kid={kid}
            scan={
              scan && kid.id === scan.kidId
                ? scan
                : undefined
            }
            isDimmed={
              scannedKid !== undefined &&
              kid.id !== scannedKid.id &&
              !runningKids.some(
                (runningKid) => runningKid.id === kid.id,
              )
            }
            isAnimated={isAnimated}
            now={now}
            isLive={isLive}
            isStacked={
              layout.columnCount < data.kids.length
            }
            isTimerShowing={runningKids.some(
              (runningKid) => runningKid.id === kid.id,
            )}
          />
        ))}
      </div>
    ) : settings?.isAllChildrenVisible === true ? (
      <div
        class="kids-points-rows"
        data-all-children="true"
        data-compact-rows={
          layout.isCompactRows ? "true" : undefined
        }
      >
        {visibleRowKids.map((kid) => (
          <KidRow
            onSelect={onSelect}
            key={kid.id}
            kid={kid}
            now={now}
            isLive={isLive}
            isTimerShowing={runningKids.some(
              (runningKid) => runningKid.id === kid.id,
            )}
            scan={scan?.kidId === kid.id ? scan : undefined}
          />
        ))}
        {overflowControl}
      </div>
    ) : runningKids.length > 1 ? (
      <div
        class="kids-points-countdowns"
        style={{
          gridTemplateColumns: `repeat(${size.width >= size.height ? 2 : 1}, minmax(0, 1fr))`,
        }}
      >
        {runningKids.map((kid) => (
          <article
            key={kid.id}
            class="kids-points-timer-card"
            style={kidStyle(kid)}
          >
            <KidOpenButton kid={kid} onSelect={onSelect} />
            <h3>{kid.name}</h3>
            <TimerProgress
              kid={kid}
              now={now}
              isLive={isLive}
            />
          </article>
        ))}
      </div>
    ) : runningKid ? (
      <article
        class="kids-points-focus"
        style={kidStyle(runningKid)}
      >
        <KidOpenButton
          kid={runningKid}
          onSelect={onSelect}
        />
        <h3>{runningKid.name}</h3>
        <TimerProgress
          kid={runningKid}
          now={now}
          isLive={isLive}
        />
      </article>
    ) : scan && scannedKid ? (
      <KidFocus
        onSelect={onSelect}
        kid={scannedKid}
        scan={scan}
        isAnimated={isAnimated}
      />
    ) : (
      <div class="kids-points-rows">
        {visibleRowKids.map((kid) => (
          <KidRow
            key={kid.id}
            kid={kid}
            onSelect={onSelect}
          />
        ))}
        {overflowControl}
      </div>
    )
  return (
    <>
      <div
        class="kids-points"
        data-color-mode={colorMode}
        data-detail={
          selectedKid && !isDetailOverlaid
            ? selectedKid.id
            : undefined
        }
        data-animated={animated}
        ref={element}
      >
        {content}
      </div>
      {selectedKid && isDetailOverlaid && overlayHost
        ? createPortal(
            <div
              class="kids-points kids-points-overlay"
              data-color-mode={colorMode}
              data-detail={selectedKid.id}
              data-animated={animated}
            >
              <KidTasksToday
                kid={selectedKid}
                now={now}
                onBack={() => selectKid(undefined)}
              />
            </div>,
            overlayHost,
          )
        : null}
    </>
  )
}
