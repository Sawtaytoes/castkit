import type { ContractData } from "@castkit/sdk/contracts"
import { isRipBayActive as isActive } from "@castkit/sdk/ripActivity"
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "preact/hooks"
import { useDragScroll } from "../views/useDragScroll.ts"
import { safeMediaUrl } from "./protocol.ts"
import {
  chooseRipPosterLayout,
  chooseRipRowsLayout,
} from "./ripPosterLayout.ts"

type RipData = ContractData["rip-deck.v1"]
type Bay = RipData["bays"][number]
const identity = (bay: Bay) =>
  `${bay.id}:${bay.jobId ?? ""}:${bay.title}:${bay.startedAt ?? ""}:${bay.state}:${bay.lastTrayCommand ?? ""}`
const labels: Record<string, string> = {
  open_bay: "Open",
  close_bay: "Close",
  clear_loaded: "Disc removed",
  cancel: "Cancel rip",
}

/** Active rows with twelve-second transition feedback and server-authorized physical controls. */
export const RipDeckView = ({
  data,
  settings = {},
  isControlEnabled,
  onAction,
}: {
  data: RipData
  settings?: Record<string, unknown>
  isControlEnabled: boolean
  onAction: (
    action: string,
    payload?: Record<string, unknown>,
  ) => Promise<void>
}) => {
  const container = useRef<HTMLDivElement>(null)
  const scrollId = useId()
  const scrollViewport = useRef<HTMLDivElement>(null)
  const dragScroll = useDragScroll()
  const [rowsSize, setRowsSize] = useState({
    width: 0,
    height: 0,
  })
  useEffect(() => {
    const element = container.current
    if (!element) return
    const measure = () => {
      const next = {
        width: element.clientWidth,
        height: element.clientHeight,
      }
      setRowsSize((current) =>
        current.width === next.width &&
        current.height === next.height
          ? current
          : next,
      )
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    measure()
    return () => observer.disconnect()
  }, [])
  const [selectedId, setSelectedId] = useState("")
  const [cancelIdentity, setCancelIdentity] = useState<
    string | null
  >(null)
  const [visibleUntil, setVisibleUntil] = useState<
    Record<string, number>
  >({})
  const previous = useRef<Record<string, string> | null>(
    null,
  )
  useEffect(() => {
    const old = previous.current
    previous.current = Object.fromEntries(
      data.bays.map((bay) => [bay.id, identity(bay)]),
    )
    if (!old) {
      return
    }
    setVisibleUntil((current) =>
      Object.fromEntries(
        data.bays
          .filter((bay) => !isActive(bay))
          .map((bay) => [
            bay.id,
            old[bay.id] !== identity(bay)
              ? Date.now() + 12_000
              : (current[bay.id] ?? 0),
          ]),
      ),
    )
  }, [data.bays])
  useEffect(() => {
    const expirations = Object.values(visibleUntil).filter(
      (expiry) => expiry > Date.now(),
    )
    if (expirations.length === 0) {
      return
    }
    const timeout = setTimeout(
      () =>
        setVisibleUntil((current) =>
          Object.fromEntries(
            Object.entries(current).filter(
              ([, expiry]) => expiry > Date.now(),
            ),
          ),
        ),
      Math.max(0, Math.min(...expirations) - Date.now()) +
        1,
    )
    return () => clearTimeout(timeout)
  }, [visibleUntil])
  useEffect(() => {
    const timeout = setTimeout(
      () => setCancelIdentity(null),
      12_000,
    )
    return () => clearTimeout(timeout)
  }, [cancelIdentity])
  const selected = data.bays.find(
    (bay) => bay.id === selectedId,
  )
  const active = data.bays.filter(isActive)
  const activeBayIds = JSON.stringify(
    active.map((bay) => bay.id),
  )
  useLayoutEffect(() => {
    const viewport = scrollViewport.current
    if (viewport) viewport.scrollTop = 0
  }, [activeBayIds])
  const focused = active.concat(
    data.bays.filter(
      (bay) =>
        !isActive(bay) &&
        (visibleUntil[bay.id] ?? 0) > Date.now(),
    ),
  )
  const notices = data.alerts.map((alert, index) => (
    <p
      key={`${alert.message}:${index}`}
      class="platform-notice"
      role="status"
    >
      {alert.message}
    </p>
  ))
  const posterLayout = chooseRipPosterLayout({
    ...rowsSize,
    count: active.length || focused.length,
    isPosterRequested:
      settings.presentation === "posters" &&
      focused.some((bay) =>
        Boolean(safeMediaUrl(bay.posterUrl)),
      ),
  })
  const isPosterPresentation =
    posterLayout?.id === "posters"
  const rowsLayout = chooseRipRowsLayout({
    ...rowsSize,
    count: active.length || focused.length,
  })
  const hasPosters =
    isPosterPresentation ||
    (posterLayout?.id === "row-posters" &&
      !rowsLayout.isCompact)
  const columns = isPosterPresentation
    ? posterLayout.columns
    : rowsLayout.columns
  const gap = isPosterPresentation ? 10 : rowsLayout.gap
  const rowHeight = isPosterPresentation
    ? 180
    : rowsLayout.height
  const trackCount = Math.ceil(focused.length / columns)
  const jobsHeight =
    trackCount * rowHeight +
    Math.max(0, trackCount - 1) * gap
  const hasOverflow = jobsHeight > rowsSize.height
  const [isScrollable, setIsScrollable] = useState(false)
  const hasOverview =
    !selectedId && data.isPresent && focused.length > 0
  useLayoutEffect(() => {
    const viewport = scrollViewport.current
    if (!viewport) return
    const measure = () => {
      setIsScrollable(
        viewport.scrollHeight > viewport.clientHeight,
      )
    }
    const observer = new ResizeObserver(measure)
    observer.observe(viewport)
    for (const child of viewport.children)
      observer.observe(child)
    measure()
    return () => observer.disconnect()
  }, [hasOverview, data.alerts])
  const fittedTracks = Math.floor(
    (rowsSize.height + gap) / (rowHeight + gap),
  )
  const scrollViewportHeight =
    hasOverflow && fittedTracks > 0
      ? fittedTracks * (rowHeight + gap) - gap
      : undefined
  const slotLabel = (bay: Bay) =>
    String(
      bay.slotNumber ??
        (Number(
          bay.name.match(
            /^(?:Bay\s*)?0*(\d+)(?:\s*[-·:]|$)/i,
          )?.[1],
        ) ||
          data.bays.indexOf(bay) + 1),
    )
  const renderDetails = (bay: Bay) => (
    <div class="platform-rip-details">
      <header class="platform-rip-detail-head">
        <button
          type="button"
          data-castkit-target={`back:${identity(bay)}`}
          onClick={() => {
            setSelectedId("")
            setCancelIdentity(null)
          }}
        >
          Back
        </button>
        <h2>
          {slotLabel(bay)} · {bay.title || "No disc"}
        </h2>
      </header>
      <div class="platform-rip-detail-content">
        {notices}
        <div class="platform-rip-disc">
          {safeMediaUrl(bay.posterUrl) ? (
            <img
              src={safeMediaUrl(bay.posterUrl)}
              alt={`Poster for ${bay.title}`}
            />
          ) : null}
          <div>
            <p>
              {bay.state} · {Math.round(bay.percent)}%
            </p>
            {bay.phase ? <p>{bay.phase}</p> : null}
            {bay.remainingSeconds !== undefined ? (
              <p>
                {Math.ceil(bay.remainingSeconds / 60)}{" "}
                minutes left
              </p>
            ) : null}
            {bay.outcome ? <p>{bay.outcome}</p> : null}
            {bay.problemText ? (
              <p role="status">{bay.problemText}</p>
            ) : null}
            <progress
              max={100}
              value={bay.percent}
              aria-label={`Slot ${slotLabel(bay)} progress`}
            />
          </div>
        </div>
        <div class="platform-actions">
          {Object.entries(labels)
            .filter(
              ([action]) =>
                bay.actions.includes(action) &&
                (action === "cancel" || !isActive(bay)),
            )
            .map(([action, label]) => (
              <button
                type="button"
                key={action}
                disabled={!isControlEnabled}
                data-castkit-target={`${action}:${identity(bay)}`}
                onClick={() =>
                  action === "cancel"
                    ? setCancelIdentity(identity(bay))
                    : void onAction(action, {
                        driveId: bay.id,
                      })
                }
              >
                {label}
              </button>
            ))}
        </div>
      </div>
      {cancelIdentity ? (
        <div
          class="platform-dialog"
          role="alertdialog"
          aria-modal="true"
          aria-label="Cancel this rip?"
        >
          <div>
            <h2>Cancel this rip?</h2>
            <p>
              The partial output stays. The tray opens after
              the ripper exits.
            </p>
            <div class="platform-actions">
              <button
                type="button"
                data-castkit-target={`keep-ripping:${cancelIdentity}`}
                onClick={() => setCancelIdentity(null)}
              >
                Keep ripping
              </button>
              <button
                type="button"
                data-castkit-target={`confirm-cancel:${cancelIdentity}`}
                disabled={
                  !isControlEnabled ||
                  cancelIdentity !== identity(bay) ||
                  !bay.actions.includes("cancel")
                }
                onClick={() => {
                  void onAction("cancel", {
                    driveId: bay.id,
                  })
                  setCancelIdentity(null)
                }}
              >
                Cancel rip
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
  return (
    <div
      ref={container}
      class="platform-rips"
      data-row-posters={String(
        hasPosters && !isPosterPresentation,
      )}
      data-presentation={
        isPosterPresentation ? "posters" : "rows"
      }
    >
      {!selected &&
      (!data.isPresent || focused.length === 0)
        ? notices
        : null}
      {selected ? (
        renderDetails(selected)
      ) : selectedId ? (
        <div class="platform-empty">
          <p>This bay is no longer available.</p>
          <button
            type="button"
            data-castkit-target={`missing-bay-back:${selectedId}`}
            onClick={() => setSelectedId("")}
          >
            Back
          </button>
        </div>
      ) : !data.isPresent ? (
        <div class="platform-empty">
          <h2>Tower is off</h2>
          <p>No drives answered.</p>
        </div>
      ) : focused.length === 0 ? (
        <div class="platform-empty">
          <h2>No rips running</h2>
          <p>Active bays will appear here.</p>
        </div>
      ) : (
        <div
          ref={scrollViewport}
          class="platform-rip-scroll"
          {...(isScrollable ? dragScroll : {})}
          data-castkit-target={
            isScrollable
              ? `scroll:rips:${scrollId}`
              : undefined
          }
          style={{ maxBlockSize: scrollViewportHeight }}
        >
          <div
            class="platform-rip-rows"
            style={{
              minBlockSize: jobsHeight,
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              ...(!isPosterPresentation && {
                gridAutoRows: `minmax(${rowHeight}px, 1fr)`,
                gap,
              }),
            }}
            data-density={
              !isPosterPresentation && rowsLayout.isCompact
                ? "compact"
                : (active.length || focused.length) <= 3
                  ? "focus"
                  : "roomy"
            }
          >
            {focused.map((bay) => (
              <button
                type="button"
                class="platform-rip-row"
                data-castkit-target={`details:${identity(bay)}`}
                key={bay.id}
                data-warning={Boolean(
                  bay.problemText ||
                    bay.state === "stalled",
                )}
                onClick={() => setSelectedId(bay.id)}
              >
                {hasPosters &&
                safeMediaUrl(bay.posterUrl) ? (
                  <span class="platform-rip-poster">
                    <img
                      src={safeMediaUrl(bay.posterUrl)}
                      alt={`Poster for ${bay.title}`}
                    />
                  </span>
                ) : null}
                <span
                  class="platform-rip-fill"
                  style={{ width: `${bay.percent}%` }}
                />
                <span class="platform-rip-number">
                  {slotLabel(bay)}
                </span>
                <span class="platform-rip-title">
                  <strong>{bay.title || "No disc"}</strong>
                  <span>
                    {bay.problemText ??
                      bay.phase ??
                      bay.state}
                  </span>
                </span>
                <strong>{Math.round(bay.percent)}%</strong>
              </button>
            ))}
          </div>
          {notices}
        </div>
      )}
    </div>
  )
}
