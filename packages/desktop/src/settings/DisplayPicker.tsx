import { DisplayMap } from "@charcuterie/ui"
import { type CSSProperties, useEffect } from "react"
import { readDesktopBridge } from "./desktopBridge.ts"
import type { SettingsDisplay } from "./settingsApi.ts"

/** The arrangement's width over its height, which limits the map's width in a short window. */
const getArrangementRatio = (
  displays: SettingsDisplay[],
) => {
  const bounds = displays.map((display) => display.bounds)
  const width =
    Math.max(...bounds.map((one) => one.x + one.width)) -
    Math.min(...bounds.map((one) => one.x))
  const height =
    Math.max(...bounds.map((one) => one.y + one.height)) -
    Math.min(...bounds.map((one) => one.y))
  return height > 0 ? width / height : 1
}

/**
 * Which monitor a new window opens on, chosen on a map of the monitors as
 * they stand. Holding the pointer over a monitor frames the real one, the
 * way Image-Viewer's display menu does.
 */
export const DisplayPicker = ({
  displays,
  selectedDisplay,
  onChange,
}: {
  displays: SettingsDisplay[]
  selectedDisplay: SettingsDisplay | undefined
  onChange: (displayId: number) => void
}) => {
  const bridge = readDesktopBridge()

  // The highlight goes away with the map, even when no pointer left it.
  useEffect(
    () => () => {
      bridge.highlightDisplay(null)
    },
    [bridge],
  )

  return (
    <div className="settings-stack">
      <div
        className="settings-display-map"
        style={
          {
            "--display-map-ratio":
              getArrangementRatio(displays),
          } as CSSProperties
        }
      >
        <DisplayMap
          label="Display"
          displays={displays.map((display) => ({
            id: String(display.id),
            name: display.label,
            detail: `${display.bounds.width} x ${display.bounds.height}`,
            bounds: display.bounds,
            isPrimary: display.isPrimary,
          }))}
          selectedId={
            selectedDisplay
              ? String(selectedDisplay.id)
              : null
          }
          onChoose={(displayId) =>
            onChange(Number(displayId))
          }
          onPoint={(displayId) =>
            bridge.highlightDisplay(
              displayId === null ? null : Number(displayId),
            )
          }
        />
      </div>
      {selectedDisplay ? (
        <p className="settings-muted settings-field-note">
          {`${selectedDisplay.position}: ${selectedDisplay.label}, ${selectedDisplay.bounds.width} x ${selectedDisplay.bounds.height}${selectedDisplay.isPrimary ? ", primary" : ""}`}
        </p>
      ) : null}
    </div>
  )
}
