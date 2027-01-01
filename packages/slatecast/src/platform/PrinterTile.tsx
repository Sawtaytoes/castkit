import type { ContractData } from "@castkit/sdk/contracts"
import { ICON_PATHS, Icon } from "../Icon.tsx"
import {
  formatRemaining,
  getPrinterJobTitle,
} from "../views/printerJob.ts"
import { useDisplayProperties } from "./displayProperties.ts"
import "./printerTile.css"

type Printer =
  ContractData["printers.v1"]["printers"][number]

/**
 * The progress line and the text row under the camera. They grow with a wide
 * tile, by the same scale as `--u` in printerTile.css.
 */
export const getPrinterTileFactsHeight = (width: number) =>
  68 * Math.min(2, Math.max(1, width / 400))

/** A shared start shorter than this is not worth hiding. */
const MINIMUM_SHARED_LENGTH = 8

/**
 * Job titles for a row of printers. Parts of one project start with the same
 * words, which would push the words that differ out of a narrow tile.
 */
export const getPrinterTileTitles = (
  printers: readonly Pick<Printer, "jobName" | "name">[],
) => {
  const titles = printers.map(
    (printer) =>
      getPrinterJobTitle(printer) || printer.jobName,
  )
  const words = titles.map((title) => title.split(" "))
  const sharedCount = Math.min(
    ...words.map((list) => list.length - 1),
    ...words.slice(1).map((list) => {
      const different = list.findIndex(
        (word, index) => word !== words[0]?.[index],
      )
      return different < 0 ? list.length : different
    }),
  )
  const sharedLength = (words[0] ?? [])
    .slice(0, sharedCount)
    .join(" ").length
  return titles.length > 1 &&
    new Set(titles).size > 1 &&
    sharedLength >= MINIMUM_SHARED_LENGTH
    ? words.map((list) =>
        list
          .slice(sharedCount)
          .join(" ")
          .replace(/^[\s·-]+/, ""),
      )
    : titles
}

/** What stands below the camera of one printer among several: how far the print is, in one row. */
export const PrinterTileFacts = ({
  printer,
  title,
  isControlEnabled,
  controlDisabledReason,
  onAction,
}: {
  printer: Printer
  title: string
  isControlEnabled: boolean
  controlDisabledReason?: string
  onAction: (action: string) => void
}) => {
  const properties = useDisplayProperties()
  const isPaused = printer.state === "paused"
  const actions = [
    isPaused
      ? {
          id: "resume",
          label: "Resume",
          icon: ICON_PATHS.play,
        }
      : {
          id: "pause",
          label: "Pause",
          icon: ICON_PATHS.pause,
        },
    { id: "stop", label: "Stop", icon: ICON_PATHS.stop },
  ]
  return (
    <>
      <div class="printer-tile-progress">
        <i
          style={{
            inlineSize: properties.hasProgress
              ? `${printer.percent}%`
              : "0%",
          }}
        />
      </div>
      <div class="printer-tile-row">
        <div class="printer-tile-text">
          <p class="printer-tile-numbers">
            {properties.hasProgress ? (
              <strong>
                {Math.round(printer.percent)}%
              </strong>
            ) : null}
            <span>
              {isPaused
                ? "Paused"
                : properties.hasRelativeTimes &&
                    printer.remainingMinutes !== undefined
                  ? `${formatRemaining(printer.remainingMinutes)} left`
                  : ""}
            </span>
          </p>
          <p
            class="printer-tile-title"
            title={printer.problemText ?? printer.jobName}
          >
            {printer.problemText ?? title}
          </p>
        </div>
        {actions.map((action) => (
          <button
            key={action.id}
            class={`printer-action ${action.id === "stop" ? "is-stop" : "is-pause"}`}
            data-castkit-target={`printer:${printer.id}:${printer.jobName}:${printer.state}:${action.id}`}
            type="button"
            aria-label={action.label}
            disabled={!isControlEnabled}
            title={
              isControlEnabled
                ? action.label
                : (controlDisabledReason ??
                  "Controls disabled")
            }
            onClick={() => onAction(action.id)}
          >
            <Icon path={action.icon} size="46%" />
          </button>
        ))}
      </div>
    </>
  )
}
