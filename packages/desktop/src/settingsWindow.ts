import { networkInterfaces } from "node:os"
import { join } from "node:path"
import {
  BrowserWindow,
  ipcMain,
  nativeTheme,
  screen,
} from "electron"
import { fetchCastkitPages } from "./castkitTargets.ts"
import {
  normalizeServerOrigin,
  resolvePageUrl,
} from "./castkitUrl.ts"
import {
  clearDisplayHighlight,
  highlightDisplay,
  readNamedDisplays,
} from "./identifyOverlay.ts"
import {
  addWindowChannel,
  highlightDisplayChannel,
  listSoundOutputsChannel,
  openWindowChannel,
  readPagesChannel,
  readSettingsChannel,
  removeWindowChannel,
  saveMusicPlayerChannel,
  savePcAudioChannel,
  saveServerOriginChannel,
  scanServersChannel,
  settingsChangedChannel,
} from "./ipcChannels.ts"
import type { SoundOutput } from "./musicPlayer.ts"
import type { PageOpen } from "./pageOpens.ts"
import {
  findServers,
  listScanNetworks,
  listScanOrigins,
} from "./serverDiscovery.ts"
import type {
  MusicPlayerSnapshot,
  PagesResult,
  PcAudioSnapshot,
  ScanResult,
  SettingsResult,
  SettingsSnapshot,
} from "./settings/settingsApi.ts"
import {
  placeSettingsWindow,
  type SettingsWindowPlacement,
  smallestSettingsSize,
} from "./settingsWindowPlacement.ts"

/** How long Windows may still adjust the window after it shows. */
const settleDelay = 150

/** A window as the main process describes it to the settings page. */
type WindowSummary = {
  id: string
  title: string
  path: string
  displayId: number | null
  isAwayFromItsDisplay: boolean
  isOpen: boolean
}

/**
 * The settings window: finding the server, adding windows, and every window
 * the app keeps, open or closed. It is a local page the app ships, reached
 * only through the handlers below, each of which checks that the request
 * came from this window.
 */
export const createSettingsWindow = ({
  distDirectory,
  iconPath,
  readServerOrigin,
  saveServerOrigin,
  addWindow,
  readWindows,
  openWindow,
  removeWindow,
  readPcAudio,
  changePcAudio,
  readMusicPlayer,
  changeMusicPlayer,
  listSoundOutputs,
  readPageOpens,
  readPlacement,
  savePlacement,
}: {
  distDirectory: string
  iconPath: string
  readServerOrigin: () => string | null
  saveServerOrigin: (serverOrigin: string) => void
  addWindow: (request: {
    url: string
    displayId: number
    isFullScreen: boolean
  }) => void
  readWindows: () => WindowSummary[]
  openWindow: (windowId: string) => void
  removeWindow: (windowId: string) => void
  readPcAudio: () => PcAudioSnapshot
  changePcAudio: (change: unknown) => SettingsResult
  readMusicPlayer: () => MusicPlayerSnapshot
  changeMusicPlayer: (
    change: unknown,
  ) => Promise<SettingsResult>
  listSoundOutputs: () => Promise<SoundOutput[]>
  /** The pages this computer opens, the most opened first. */
  readPageOpens: () => PageOpen[]
  /** Where the settings window was left, or `null` before its first opening. */
  readPlacement: () => SettingsWindowPlacement | null
  savePlacement: (
    placement: SettingsWindowPlacement,
  ) => void
}) => {
  const current: { window: BrowserWindow | null } = {
    window: null,
  }

  const isFromSettings = (senderId: number) =>
    current.window !== null &&
    !current.window.isDestroyed() &&
    current.window.webContents.id === senderId

  const refused: SettingsResult = {
    isDone: false,
    error: "Only the settings window can change settings.",
  }

  const readWindowId = (input: unknown) =>
    typeof input === "string" &&
    readWindows().some((summary) => summary.id === input)
      ? input
      : null

  ipcMain.handle(
    readSettingsChannel,
    (event): SettingsSnapshot | null => {
      if (!isFromSettings(event.sender.id)) {
        return null
      }
      const displays = readNamedDisplays()
      return {
        serverOrigin: readServerOrigin(),
        displays: displays.map((display) => ({
          id: display.id,
          position: display.position,
          label: display.label || "Display",
          bounds: display.bounds,
          isPrimary: display.isPrimary,
        })),
        windows: readWindows().map((summary) => ({
          id: summary.id,
          title: summary.title,
          path: summary.path,
          displayPosition:
            displays.find(
              (display) => display.id === summary.displayId,
            )?.position ?? null,
          isAwayFromItsDisplay:
            summary.isAwayFromItsDisplay,
          isOpen: summary.isOpen,
        })),
        pcAudio: readPcAudio(),
        musicPlayer: readMusicPlayer(),
        pageOpens: readPageOpens(),
      }
    },
  )

  ipcMain.handle(
    savePcAudioChannel,
    (event, change: unknown): SettingsResult =>
      isFromSettings(event.sender.id)
        ? changePcAudio(change)
        : refused,
  )

  ipcMain.handle(
    saveMusicPlayerChannel,
    async (
      event,
      change: unknown,
    ): Promise<SettingsResult> =>
      isFromSettings(event.sender.id)
        ? changeMusicPlayer(change)
        : refused,
  )

  ipcMain.handle(
    listSoundOutputsChannel,
    async (event): Promise<SoundOutput[]> =>
      isFromSettings(event.sender.id)
        ? listSoundOutputs()
        : [],
  )

  ipcMain.handle(
    readPagesChannel,
    async (event): Promise<PagesResult> => {
      if (!isFromSettings(event.sender.id)) {
        return { pages: [], error: refused.error }
      }
      const serverOrigin = readServerOrigin()
      return serverOrigin
        ? fetchCastkitPages(serverOrigin)
        : { pages: [], error: "Choose a server first." }
    },
  )

  ipcMain.handle(
    scanServersChannel,
    async (event): Promise<ScanResult> => {
      if (!isFromSettings(event.sender.id)) {
        return { servers: [], networks: [] }
      }
      const networks = listScanNetworks(networkInterfaces())
      return {
        servers: await findServers({
          origins: listScanOrigins(networks),
        }),
        networks: networks.map((network) => `${network}.x`),
      }
    },
  )

  ipcMain.handle(
    saveServerOriginChannel,
    (event, input: unknown): SettingsResult => {
      if (!isFromSettings(event.sender.id)) {
        return refused
      }
      const serverOrigin =
        typeof input === "string"
          ? normalizeServerOrigin(input)
          : null
      if (!serverOrigin) {
        return {
          isDone: false,
          error:
            "Enter an http or https address, for example http://castkit.local:8788.",
        }
      }
      saveServerOrigin(serverOrigin)
      return { isDone: true }
    },
  )

  ipcMain.handle(
    addWindowChannel,
    (event, request: unknown): SettingsResult => {
      if (!isFromSettings(event.sender.id)) {
        return refused
      }
      const serverOrigin = readServerOrigin()
      if (!serverOrigin) {
        return {
          isDone: false,
          error: "Choose a server first.",
        }
      }
      if (
        typeof request !== "object" ||
        request === null ||
        !("page" in request) ||
        typeof request.page !== "string" ||
        !("displayId" in request) ||
        typeof request.displayId !== "number" ||
        !("isFullScreen" in request) ||
        typeof request.isFullScreen !== "boolean"
      ) {
        return {
          isDone: false,
          error: "The request is malformed.",
        }
      }
      const resolved = resolvePageUrl({
        input: request.page,
        serverOrigin,
      })
      if ("error" in resolved) {
        return { isDone: false, error: resolved.error }
      }
      addWindow({
        url: resolved.url,
        displayId: request.displayId,
        isFullScreen: request.isFullScreen,
      })
      return { isDone: true }
    },
  )

  ipcMain.handle(
    openWindowChannel,
    (event, input: unknown): SettingsResult => {
      if (!isFromSettings(event.sender.id)) {
        return refused
      }
      const windowId = readWindowId(input)
      if (!windowId) {
        return {
          isDone: false,
          error: "That window no longer exists.",
        }
      }
      openWindow(windowId)
      return { isDone: true }
    },
  )

  ipcMain.handle(
    removeWindowChannel,
    (event, input: unknown): SettingsResult => {
      if (!isFromSettings(event.sender.id)) {
        return refused
      }
      const windowId = readWindowId(input)
      if (!windowId) {
        return {
          isDone: false,
          error: "That window no longer exists.",
        }
      }
      removeWindow(windowId)
      return { isDone: true }
    },
  )

  ipcMain.on(
    highlightDisplayChannel,
    (event, displayId: unknown) => {
      if (!isFromSettings(event.sender.id)) {
        return
      }
      if (typeof displayId === "number") {
        highlightDisplay(displayId)
      } else {
        clearDisplayHighlight()
      }
    },
  )

  /** Tell an open settings page that the windows or the displays changed. */
  const notifyChanged = () => {
    // A closing window loses its page a moment before it is destroyed.
    if (
      current.window &&
      !current.window.isDestroyed() &&
      !current.window.webContents.isDestroyed()
    ) {
      current.window.webContents.send(
        settingsChangedChannel,
      )
    }
  }

  /** Open the settings window, or bring it forward if it is open. */
  const open = () => {
    if (current.window && !current.window.isDestroyed()) {
      if (current.window.isMinimized()) {
        current.window.restore()
      }
      current.window.show()
      current.window.focus()
      return
    }
    const placement = readPlacement()
    const bounds = placeSettingsWindow({
      placement,
      displays: screen.getAllDisplays(),
      currentDisplay: screen.getDisplayNearestPoint(
        screen.getCursorScreenPoint(),
      ),
    })
    const settingsWindow = new BrowserWindow({
      ...bounds,
      show: false,
      // A display can be smaller than that.
      minWidth: Math.min(
        smallestSettingsSize.width,
        bounds.width,
      ),
      minHeight: Math.min(
        smallestSettingsSize.height,
        bounds.height,
      ),
      title: "CastKit settings",
      icon: iconPath,
      autoHideMenuBar: true,
      backgroundColor: nativeTheme.shouldUseDarkColors
        ? "#0f1115"
        : "#ffffff",
      webPreferences: {
        preload: join(distDirectory, "settingsPreload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webviewTag: false,
      },
    })
    settingsWindow.setMenu(null)
    settingsWindow.webContents.on(
      "will-navigate",
      (event) => {
        event.preventDefault()
      },
    )
    settingsWindow.webContents.setWindowOpenHandler(() => ({
      action: "deny",
    }))
    current.window = settingsWindow
    settingsWindow.once("ready-to-show", () => {
      // Set twice for the same reason as a page window: the constructor's
      // bounds land in the wrong space on a monitor whose scale differs from
      // the primary's. Only a later move or resize is the person's.
      settingsWindow.setBounds(bounds)
      if (placement?.isMaximized) {
        settingsWindow.maximize()
      }
      settingsWindow.show()
      // Windows can still resize it for the monitor's scale after it shows.
      // Saved, that would change the size a little at every opening.
      setTimeout(() => {
        if (settingsWindow.isDestroyed()) {
          return
        }
        if (
          !settingsWindow.isMaximized() &&
          !settingsWindow.isMinimized()
        ) {
          settingsWindow.setBounds(bounds)
        }
        // The events of that last change come a moment later, and are not the
        // person's either. Started from here, so a busy computer cannot run
        // both timers at once.
        setTimeout(startRemembering, settleDelay)
      }, settleDelay)
    })
    const startRemembering = () => {
      if (settingsWindow.isDestroyed()) {
        return
      }
      settingsWindow.on("move", rememberPlacement)
      settingsWindow.on("resize", rememberPlacement)
      settingsWindow.on("maximize", rememberPlacement)
      settingsWindow.on("unmaximize", rememberPlacement)
      if (
        settingsWindow.isMaximized() !==
        (placement?.isMaximized ?? false)
      ) {
        rememberPlacement()
      }
    }
    const rememberPlacement = () => {
      // Off screen while minimized, on Windows.
      if (!settingsWindow.isMinimized()) {
        savePlacement({
          bounds: settingsWindow.getNormalBounds(),
          isMaximized: settingsWindow.isMaximized(),
        })
      }
    }
    // A highlight left behind by a pointer that never sent its "leave".
    settingsWindow.on("blur", clearDisplayHighlight)
    settingsWindow.on("closed", () => {
      clearDisplayHighlight()
      current.window = null
    })
    void settingsWindow.loadFile(
      join(distDirectory, "settings", "index.html"),
    )
  }

  return { open, notifyChanged }
}
