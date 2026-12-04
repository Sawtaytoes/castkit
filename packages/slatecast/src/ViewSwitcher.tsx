import type {
  TargetedFocusEvent,
  TargetedPointerEvent,
} from "preact"
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "preact/hooks"
import { activeView, device, sendCommand } from "./state.ts"
import { cancelViewSwipe } from "./viewSwipe.ts"
import { FOCUSABLE_SELECTOR } from "./views/useDialogFocus.ts"
import { useDragScroll } from "./views/useDragScroll.ts"

/** Travel from either screen edge that opens the view drawer. */
export const EDGE_PULL_COMMIT_PIXELS = 48

/*
 * Layout top in the stage's own frame, before the drawer scrolls. The walk
 * stops at the stage: its turn is not part of that frame.
 */
const layoutTopBeforeStage = (element: HTMLElement) => {
  const parent = element.offsetParent
  const parentTop =
    parent instanceof HTMLElement &&
    !parent.classList.contains("stage")
      ? layoutTopBeforeStage(parent)
      : 0
  return element.offsetTop + parentTop
}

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
  /*
   * What had focus as the drawer opened, kept from before the render that
   * draws the drawer: that render removes the edge a key opened it from.
   */
  const openerRef = useRef<HTMLElement | null>(null)
  /*
   * The option a finger is on. Focus from that press must not scroll: the
   * click lands on the words under the finger. Cleared after the press, so
   * a later Tab still reveals.
   */
  const pressedOptionRef = useRef<Element | null>(null)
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
  // A profile that takes the drawer away closes it, and it stays closed.
  const isOpen = hasDrawer && openEdge !== null

  useEffect(() => {
    if (!hasDrawer) {
      // A pull on edges that went away cannot open the drawer they return.
      pull.current = null
      setOpenEdge(null)
    }
  }, [hasDrawer])

  // A live update that removes the focused option keeps focus in the drawer.
  useLayoutEffect(() => {
    const activeElement = document.activeElement
    if (
      isOpen &&
      (activeElement === null ||
        activeElement === document.body)
    ) {
      closeRef.current?.focus()
    }
  })

  /*
   * The drawer covers the view, so the view leaves the keyboard and the
   * accessibility tree while it is open: no key can reach a control the
   * drawer hides, such as the Stop in a question the view had open. The view
   * and the swipe edges come before the switcher on the stage; the hand-back
   * edges after it stay above the drawer, as they are drawn. A view that a
   * live update puts on the stage meanwhile is covered too, and a swipe a
   * finger began before the drawer opened is dropped. Focus moves into the
   * drawer, Escape closes it, and closing gives focus back to what had it,
   * or else to the drawer's own handle at the edge that opened it; a modal
   * question still open in the view takes it first.
   */
  useLayoutEffect(() => {
    const switcher = switcherRef.current
    const stage = switcher?.parentElement
    if (!isOpen || !switcher || !stage) {
      return undefined
    }
    const covered = new Set<HTMLElement>()
    const cover = () => {
      for (
        let sibling = switcher.previousElementSibling;
        sibling;
        sibling = sibling.previousElementSibling
      ) {
        if (
          sibling instanceof HTMLElement &&
          !sibling.inert
        ) {
          sibling.inert = true
          covered.add(sibling)
        }
      }
    }
    cover()
    cancelViewSwipe()
    const observer = new MutationObserver(cover)
    observer.observe(stage, { childList: true })
    const focused = openerRef.current
    openerRef.current = null
    const openedEdge = openEdge
    closeRef.current?.focus()
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenEdge(null)
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
      observer.disconnect()
      for (const element of covered) {
        element.inert = false
      }
      /*
       * A modal question the view still has open keeps the keyboard: if
       * what had focus lies outside it, as the edge a mouse click focused
       * does, focus goes to the question's first control instead, so no
       * key reaches a control the question covers.
       */
      const openModal = Array.from(covered)
        .map((element) =>
          element.querySelector<HTMLElement>(
            '[aria-modal="true"]',
          ),
        )
        .find((modal) => modal !== null)
      if (
        openModal &&
        !(focused && openModal.contains(focused))
      ) {
        const firstControl =
          openModal.querySelector<HTMLElement>(
            FOCUSABLE_SELECTOR,
          )
        firstControl?.focus()
        if (
          firstControl &&
          document.activeElement === firstControl
        ) {
          return
        }
      }
      // A control the view folded away meanwhile is still connected, but
      // takes no focus; then the handle does.
      focused?.focus()
      if (focused && document.activeElement === focused) {
        return
      }
      // The handles are drawn again once the drawer closes.
      queueMicrotask(() => {
        const isFocusFree =
          document.activeElement === null ||
          document.activeElement === document.body
        if (isFocusFree && switcher.isConnected) {
          switcher
            .querySelector<HTMLElement>(
              `.view-edge-handle.is-${openedEdge}`,
            )
            ?.focus()
        }
      })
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
      startX: event.clientX,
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
    // A handle a render removed has no pull left to finish.
    if (!event.currentTarget.isConnected) {
      pull.current = null
      return
    }
    const distance = event.clientX - current.startX
    const inwardDistance =
      current.edge === "left" ? distance : -distance
    if (inwardDistance >= EDGE_PULL_COMMIT_PIXELS) {
      openDrawer(current.edge)
      pull.current = null
    }
  }

  // Only the pointer that pulled ends its pull.
  const endPull = (
    event: TargetedPointerEvent<HTMLButtonElement>,
  ) => {
    if (pull.current?.pointerId === event.pointerId) {
      pull.current = null
    }
  }

  const rememberOptionPress = (
    event: TargetedPointerEvent<HTMLElement>,
  ) => {
    const { target } = event
    pressedOptionRef.current =
      target instanceof Element
        ? target.closest(".view-drawer-option")
        : null
  }

  // Focus from the press is delivered before this microtask runs.
  const forgetOptionPress = () => {
    const pressedOption = pressedOptionRef.current
    queueMicrotask(() => {
      if (pressedOptionRef.current === pressedOption) {
        pressedOptionRef.current = null
      }
    })
  }

  /*
   * An option taller than the drawer's padded band, as a long name on a
   * small round panel wraps, cannot lie wholly on the glass. Keyboard focus
   * shows its start, the first words, from either direction, at the band's
   * top inset. A press does not: the drawer must not move the option out
   * from under the finger before its click.
   *
   * :focus-visible is not the signal. After a pointer anywhere in this
   * document, a later Tab focuses the option without that pseudo, and the
   * browser's own focus scroll then parks the start above the glass.
   */
  const revealOptionStart = (
    event: TargetedFocusEvent<HTMLElement>,
  ) => {
    const drawer = event.currentTarget
    const option = event.target
    const pressedOption = pressedOptionRef.current
    const isPressedOption =
      option instanceof Element &&
      pressedOption !== null &&
      (pressedOption === option ||
        pressedOption.contains(option))
    if (
      isPressedOption ||
      !(option instanceof HTMLElement) ||
      !option.classList.contains("view-drawer-option")
    ) {
      return
    }
    const drawerStyle = getComputedStyle(drawer)
    const paddingTop = Number.parseFloat(
      drawerStyle.paddingTop,
    )
    const paddingBottom = Number.parseFloat(
      drawerStyle.paddingBottom,
    )
    const band =
      drawer.clientHeight - paddingTop - paddingBottom
    if (option.offsetHeight <= band) {
      return
    }
    const maximumScrollTop = Math.max(
      0,
      drawer.scrollHeight - drawer.clientHeight,
    )
    const alignedScrollTop =
      layoutTopBeforeStage(option) - paddingTop
    drawer.scrollTop = Math.min(
      Math.max(0, alignedScrollTop),
      maximumScrollTop,
    )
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
            onPointerDown={(event) => {
              dragScroll.onPointerDown(event)
              rememberOptionPress(event)
            }}
            onPointerUp={(event) => {
              dragScroll.onPointerUp(event)
              forgetOptionPress()
            }}
            onPointerCancel={(event) => {
              dragScroll.onPointerCancel(event)
              forgetOptionPress()
            }}
            onFocusIn={revealOptionStart}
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
                ×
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
