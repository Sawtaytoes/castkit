import type {
  ChannelSnapshot,
  ContractData,
  ViewDefinition,
  ViewPanel,
} from "@castkit/sdk/contracts"
import { selectPanelData } from "@castkit/sdk/panelSelection"
import { getActiveScoreboard } from "@castkit/sdk/scoreboard"

/** `automaticDeviceIds` value for every display that can carry the view. */
export const ALL_DISPLAYS = "all"

type AutomaticPanel = {
  specId: string
  type: string
  /** Whether a view that a person holds goes before this one. */
  isBelowHeldView: boolean
  /** Whether the bound data has something to show at `now`. */
  hasContent: (options: {
    panel: ViewPanel
    data: unknown
    now: number
  }) => boolean
}

const hasActiveTimer: AutomaticPanel["hasContent"] = ({
  panel,
  data,
  now,
}) => {
  const selected = selectPanelData({
    ...panel,
    data,
  }) as ContractData["entities.v1"] | null
  // A cancelled timer in its undo window keeps the view up,
  // so its Undo card stays on screen until the window closes.
  return Boolean(
    selected?.entities?.some(
      (entity) =>
        entity.state === "paused" ||
        (entity.state === "active" &&
          Date.parse(
            String(entity.attributes.finishes_at),
          ) > now) ||
        (entity.state === "canceling" &&
          Date.parse(String(entity.attributes.cancels_at)) >
            now),
    ),
  )
}

/**
 * The views that take a display by themselves, the most important one first.
 * Somebody set a timer for one room, so it goes before a game that every room
 * shows.
 */
const AUTOMATIC_PANELS: AutomaticPanel[] = [
  {
    specId: "timers",
    type: "entities.v1",
    isBelowHeldView: false,
    hasContent: hasActiveTimer,
  },
  {
    specId: "scoreboard",
    type: "scoreboard.v1",
    isBelowHeldView: true,
    hasContent: ({ data, now }) =>
      Boolean(
        getActiveScoreboard({
          data: data as ContractData["scoreboard.v1"],
          now,
        }),
      ),
  },
]

/** `all` leaves out reduced-ink panels: a score changes too often for ePaper. */
const isForDevice = ({
  panel,
  deviceId,
  colorMode,
}: {
  panel: ViewPanel
  deviceId: string
  colorMode: string | undefined
}) => {
  const ids =
    typeof panel.settings.automaticDeviceIds === "string"
      ? panel.settings.automaticDeviceIds
          .split(",")
          .map((id) => id.trim())
      : []
  return (
    ids.includes(deviceId) ||
    (ids.includes(ALL_DISPLAYS) && colorMode === "full")
  )
}

/**
 * The view that shows by itself on an instant or fast display, or `undefined`.
 * It only chooses what is drawn. It never turns a display on or makes it
 * brighter, so a display that is dark for the night stays dark.
 */
export const findAutomaticView = ({
  deviceId,
  colorMode,
  isViewHeld,
  views,
  getChannel,
  now = Date.now(),
}: {
  deviceId: string
  colorMode: string | undefined
  /** Whether somebody uses the display at this moment. */
  isViewHeld: boolean
  views: ViewDefinition[]
  getChannel: (id: string) => ChannelSnapshot | undefined
  now?: number
}) =>
  AUTOMATIC_PANELS.filter(
    ({ isBelowHeldView }) =>
      !(isViewHeld && isBelowHeldView),
  ).flatMap(
    ({ specId, type, hasContent }) =>
      views.find((view) =>
        view.panels.some((panel) => {
          if (
            panel.specId !== specId ||
            !isForDevice({ panel, deviceId, colorMode })
          )
            return false
          const channel = panel.bindings.data
            ? getChannel(panel.bindings.data)
            : undefined
          return Boolean(
            channel?.type === type &&
              channel.data &&
              hasContent({
                panel,
                data: channel.data,
                now,
              }),
          )
        }),
      ) ?? [],
  )[0]
