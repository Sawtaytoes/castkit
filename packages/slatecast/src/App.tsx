import { getIsGrayscaleTextRequired } from "@castkit/shared/panels/pixelGrid"
import type { ComponentType } from "preact"
import { useEffect, useLayoutEffect } from "preact/hooks"
import {
  getHasHandBackEdge,
  HandBackEdge,
} from "./HandBackEdge.tsx"
import { finishNavigation } from "./navigationFeedback.ts"
import { activeView, device, settings } from "./state.ts"
import { ViewSwipeEdges } from "./ViewSwipeEdges.tsx"
import { ViewSwitcher } from "./ViewSwitcher.tsx"
import {
  beginViewSwipe,
  cancelViewSwipe,
  endViewSwipe,
  trackViewSwipe,
} from "./viewSwipe.ts"
import { Ambient } from "./views/Ambient.tsx"
import { Calendar } from "./views/Calendar.tsx"
import { Clock } from "./views/Clock.tsx"
import { DisplayTest } from "./views/DisplayTest.tsx"
import { ExternalView } from "./views/ExternalView.tsx"
import { FilamentSpoolScale } from "./views/FilamentSpoolScale.tsx"
import { NowPlaying } from "./views/NowPlaying.tsx"
import { PhotoFrame } from "./views/PhotoFrame.tsx"
import { PrinterStatus } from "./views/PrinterStatus.tsx"
import { Queue } from "./views/Queue.tsx"
import { TouchTest } from "./views/TouchTest.tsx"
import { Weather } from "./views/Weather.tsx"

/**
 * Maps a view's `clientId` (from the server's browser view registry, delivered
 * over the WebSocket `view` message) to its component.
 */
export const viewByClientId: Record<string, ComponentType> =
  {
    "now-playing": NowPlaying,
    queue: () => <Queue />,
    "print-queue": () => <Queue isPrintQueue />,
    ambient: Ambient,
    clock: Clock,
    weather: Weather,
    calendar: Calendar,
    "photo-frame": PhotoFrame,
    "printer-status": PrinterStatus,
    "filament-spool-scale": () => <FilamentSpoolScale />,
    "touch-test": TouchTest,
    "display-test": DisplayTest,
  }

/**
 * Root: applies the dynamic settings (rotation as a CSS transform so an HA
 * automation can flip a motorized mount live; theme), the circle-safe inset
 * for round panels, and swaps views on the WebSocket `view` message — no
 * reloads, ever.
 *
 * The stage also carries the view swipe, because a gesture that reveals a view
 * cannot live inside the view it replaces. A touch panel only: the handlers go
 * on when `hasTouch` is set, so a mouse-driven display behaves as it always
 * did.
 *
 * Lives here rather than in `main.tsx` so tests can mount the real root
 * without triggering that module's render/connect side effects.
 */
/**
 * What a panel shows when it is asked for a view its bundle does not have.
 *
 * This used to fall back to Now Playing, which is why the 2026-09-23 fault read
 * as an idle panel: a workbench display running a two-day-old bundle was told
 * to show `printer-status`, had no such view, and put "Nothing playing" on the
 * glass over two running prints. The panel was stale, not idle, and nothing on
 * the glass said so.
 *
 * A current bundle should never reach this: a build change reloads the panel
 * (see `state.ts`). It is here so the next mismatch names itself.
 */
const UnknownView = () => (
  <div class="idle">
    <div class="idle-title">
      This display is out of date
    </div>
    <div class="idle-label">
      Reload it to get the current views
    </div>
  </div>
)

export const App = () => {
  const profile = device.value
  useLayoutEffect(
    () => finishNavigation(),
    [activeView.value],
  )
  const { orientation, theme } = settings.value
  // A view can keep its controls clear of the hand-back edges while they lie
  // over it.
  const hasHandBackEdge = getHasHandBackEdge()
  const isSideways =
    orientation === 90 || orientation === 270

  useEffect(() => {
    if (
      new URLSearchParams(window.location.search).get(
        "preview",
      ) === "1" &&
      window.parent !== window
    ) {
      window.parent.postMessage(
        {
          type: "castkit-preview-orientation",
          deviceId: profile?.id,
          orientation,
        },
        window.location.origin,
      )
    }
  }, [profile?.id, orientation])

  // The token palette hangs off `data-scheme` on <html>. Explicit settings
  // win; Auto follows the device system scheme, including later OS changes.
  useEffect(() => {
    const mediaQuery = window.matchMedia(
      "(prefers-color-scheme: dark)",
    )
    const applyScheme = () => {
      document.documentElement.dataset.scheme =
        theme === "Auto"
          ? mediaQuery.matches
            ? "dark"
            : "light"
          : theme.toLowerCase()
    }
    applyScheme()
    if (theme !== "Auto") {
      return undefined
    }
    mediaQuery.addEventListener("change", applyScheme)
    return () => {
      mediaQuery.removeEventListener("change", applyScheme)
    }
  }, [theme])

  /*
   * Re-stamp the Axis A panel facts on <html>. The page shell already wrote
   * them, so this changes nothing on a first load; it exists because the
   * profile arrives again on every reconnect, and a panel holds its page for
   * weeks. Without this, editing a display's `pixelGrid` in the admin panel
   * would need somebody to walk to the glass and reload it.
   *
   * `data-grayscale-text` is the derived one: whether subpixel antialiasing is
   * safe depends on the stripe AND on how the unit is hung, and `orientation`
   * is a live setting an HA automation can flip under a motorized mount.
   */
  useEffect(() => {
    if (!profile) {
      return
    }
    const { dataset } = document.documentElement
    dataset.repaint = profile.repaint
    dataset.contrast = profile.contrast ?? "standard"
    dataset.panelDithering = String(
      profile.hasPanelDithering,
    )
    dataset.pixelGrid = profile.pixelGrid
    dataset.delivery = profile.delivery
    dataset.input = profile.hasTouch ? "touch" : "none"
    dataset.grayscaleText = String(
      getIsGrayscaleTextRequired({
        orientation,
        pixelGrid: profile.pixelGrid,
      }),
    )
    // The layout box, so a view can size against the panel rather than the
    // viewport. See the page shell for why the two differ on a rotated mount.
    const { style } = document.documentElement
    style.setProperty("--panel-width", `${profile.width}px`)
    style.setProperty(
      "--panel-height",
      `${profile.height}px`,
    )
    style.setProperty(
      "--panel-min",
      `${Math.min(profile.width, profile.height)}px`,
    )
  }, [
    orientation,
    profile?.delivery,
    profile?.contrast,
    profile?.hasPanelDithering,
    profile?.hasTouch,
    profile?.height,
    profile?.pixelGrid,
    profile?.repaint,
    profile?.width,
  ])

  if (!profile) {
    return (
      <div class="idle">
        <div class="idle-title">Unknown device</div>
      </div>
    )
  }

  const ActiveView = activeView.value.startsWith(
    "external-view:",
  )
    ? ExternalView
    : (viewByClientId[activeView.value] ?? UnknownView)

  return (
    <div
      class={`stage shape-${profile.shape}${profile.hasTouch ? "" : " touchless"}${hasHandBackEdge ? " has-hand-back-edge" : ""}`}
      data-theme={theme.toLowerCase()}
      data-view={activeView.value}
      data-castkit-ready="true"
      data-stage-orientation={orientation}
      onPointerDown={
        profile.hasTouch ? beginViewSwipe : undefined
      }
      onPointerMove={
        profile.hasTouch ? trackViewSwipe : undefined
      }
      onPointerUp={
        profile.hasTouch ? endViewSwipe : undefined
      }
      onPointerCancel={
        profile.hasTouch ? cancelViewSwipe : undefined
      }
      style={{
        transform:
          orientation === 0
            ? undefined
            : `rotate(${orientation}deg)`,
        width: isSideways ? "100vh" : "100vw",
        height: isSideways ? "100vw" : "100vh",
        /*
         * A turned stage is wider or taller than the window. `margin: auto`
         * cannot center a box wider than its container, so on a portrait
         * window the stage would turn about the wrong point and leave the
         * glass. Place its center on the window's center instead.
         */
        ...(isSideways
          ? {
              inset: "auto",
              left: "calc((100vw - 100vh) / 2)",
              top: "calc((100vh - 100vw) / 2)",
              margin: 0,
            }
          : {}),
      }}
    >
      <ActiveView />
      <ViewSwipeEdges />
      <ViewSwitcher />
      <HandBackEdge />
    </div>
  )
}
