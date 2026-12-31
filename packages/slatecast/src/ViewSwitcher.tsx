import type { TargetedPointerEvent } from "preact"
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "preact/hooks"
import { ICON_PATHS, Icon } from "./Icon.tsx"
import { getStagePoint } from "./stagePointer.ts"
import { activeView, device, sendCommand } from "./state.ts"
import { cancelViewSwipe } from "./viewSwipe.ts"
import { useDragScroll } from "./views/useDragScroll.ts"

/** Travel from either screen edge that opens the view drawer. */
export const EDGE_PULL_COMMIT_PIXELS = 48

type Edge = "left" | "right"

type EdgePull = {
  edge: Edge
  pointerId: number
  startX: number
}

/**
 * Panel navigation that remains above every view, including external iframes.
 *
 * Either undrawn, full-height edge can be tapped or pulled inward. The drawer then
 * presents the views CastKit offered for this device as large direct targets.
 */
export const ViewSwitcher = () => {
  const profile = device.value
  const [openEdge, setOpenEdge] = useState<Edge | null>(
    null,
  )
  const pull = useRef<EdgePull | null>(null)
  const switcherRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  // A long list of views scrolls under a finger on Linux WebKit too.
  const dragScroll = useDragScroll()
  const openerRef = useRef<HTMLElement | null>(null)
  const openDrawer = (edge: Edge) => {
    const activeElement = document.activeElement
    openerRef.current =
      activeElement instanceof HTMLElement &&
      activeElement !== document.body
        ? activeElement
        : null
    setOpenEdge(edge)
  }
  const hasDrawer = Boolean(
    profile?.hasTouch &&
      profile.hasViewDrawer &&
      profile.views.length >= 2,
  )
  const isOpen = hasDrawer && openEdge !== null

  useEffect(() => {
    if (!hasDrawer) {
      pull.current = null
      setOpenEdge(null)
    }
  }, [hasDrawer])

  /*
   * While the drawer is open, earlier siblings on the stage (the view and
   * swipe edges) become inert so keyboard input cannot reach controls hidden
   * behind it. Hand-back edges come after the switcher and stay active.
   */
  useLayoutEffect(() => {
    const switcher = switcherRef.current
    if (!isOpen || !switcher) {
      return undefined
    }
    const siblings = Array.from(
      switcher.parentElement?.children ?? [],
    )
    const switcherIndex = siblings.indexOf(switcher)
    const covered = siblings
      .slice(0, Math.max(0, switcherIndex))
      .filter(
        (element): element is HTMLElement =>
          element instanceof HTMLElement && !element.inert,
      )
    covered.forEach((element) => {
      element.inert = true
    })
    cancelViewSwipe()
    const focused = openerRef.current
    openerRef.current = null
    closeRef.current?.focus()
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenEdge(null)
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
      covered.forEach((element) => {
        element.inert = false
      })
      if (focused?.isConnected) {
        focused.focus()
      }
    }
  }, [isOpen])

  if (!hasDrawer || !profile) {
    return null
  }

  const beginPull = (
    edge: Edge,
    event: TargetedPointerEvent<HTMLButtonElement>,
  ) => {
    pull.current = {
      edge,
      pointerId: event.pointerId,
      // Inward is along the turned stage's x axis, not the window's.
      startX: getStagePoint(event).x,
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // A synthetic or already-cancelled pointer cannot be captured. The edge
      // still receives ordinary moves, so opening remains available.
    }
  }

  const trackPull = (
    event: TargetedPointerEvent<HTMLButtonElement>,
  ) => {
    const current = pull.current
    if (!current || current.pointerId !== event.pointerId) {
      return
    }
    if (!event.currentTarget.isConnected) {
      pull.current = null
      return
    }
    const distance = getStagePoint(event).x - current.startX
    const inwardDistance =
      current.edge === "left" ? distance : -distance
    if (inwardDistance >= EDGE_PULL_COMMIT_PIXELS) {
      openDrawer(current.edge)
      pull.current = null
    }
  }

  const endPull = (
    event: TargetedPointerEvent<HTMLButtonElement>,
  ) => {
    if (pull.current?.pointerId === event.pointerId) {
      pull.current = null
    }
  }

  const requestView = (clientId: string) => {
    setOpenEdge(null)
    sendCommand({ action: "view", value: clientId })
  }

  return (
    <div
      ref={switcherRef}
      class="view-switcher"
      onPointerDown={(event) => event.stopPropagation()}
      onPointerMove={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
    >
      {!isOpen ? (
        (["left", "right"] as const).map((edge) => (
          <button
            key={edge}
            type="button"
            class={`view-edge-handle is-${edge}`}
            data-castkit-target={`navigation-edge:${edge}`}
            aria-label={`Open views from ${edge} edge`}
            onClick={() => openDrawer(edge)}
            onPointerDown={(event) =>
              beginPull(edge, event)
            }
            onPointerMove={trackPull}
            onPointerUp={endPull}
            onPointerCancel={endPull}
          />
        ))
      ) : (
        <>
          <button
            type="button"
            class="view-drawer-scrim"
            data-castkit-target="view-drawer:scrim"
            aria-label="Close views"
            onClick={() => setOpenEdge(null)}
          />
          <section
            class={`view-drawer is-${openEdge}`}
            data-castkit-target="view-drawer:panel"
            role="dialog"
            aria-label="Views"
            {...dragScroll}
          >
            <header class="view-drawer-header">
              <h1>Views</h1>
              <button
                ref={closeRef}
                type="button"
                class="view-drawer-close"
                data-castkit-target="view-drawer:close"
                aria-label="Close views"
                onClick={() => setOpenEdge(null)}
              >
                <Icon path={ICON_PATHS.close} size="1em" />
              </button>
            </header>
            <div class="view-drawer-options">
              {profile.views.map((view) => (
                <button
                  key={view.clientId}
                  type="button"
                  class="view-drawer-option"
                  data-castkit-target={`view-drawer:select:${view.clientId}`}
                  aria-pressed={
                    activeView.value === view.clientId
                  }
                  onClick={() => requestView(view.clientId)}
                >
                  {view.name}
                </button>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  )
}
