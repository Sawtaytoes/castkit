import { randomUUID } from "node:crypto"
import { hostname, networkInterfaces } from "node:os"
import { join } from "node:path"
import { startSelfUpdate } from "@charcuterie/server/electron"
import {
  app,
  autoUpdater,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  powerMonitor,
  screen,
  Tray,
} from "electron"
import isSquirrelStartup from "electron-squirrel-startup"
import {
  buildApplicationMenu,
  buildTrayMenu,
  buildWindowMenuBar,
  buildWindowPopupMenu,
  type MenuActions,
} from "./appMenus.ts"
import {
  createWindowId,
  type DesktopState,
  loadDesktopState,
  saveDesktopState,
} from "./desktopState.ts"
import {
  identifyDisplays,
  readNamedDisplays,
} from "./identifyOverlay.ts"
import { viewChannel } from "./ipcChannels.ts"
import {
  migrateLaunchAtLogin,
  readLaunchAtLogin,
  writeLaunchAtLogin,
} from "./launchAtLogin.ts"
import { findMusicAssistant } from "./musicAssistantDiscovery.ts"
import { createMusicPlayer } from "./musicPlayer.ts"
import {
  applyMusicPlayerChange,
  describeMusicPlayerStatus,
  type MusicPlayerSettings,
} from "./musicPlayerSettings.ts"
import {
  includeWindowPages,
  type PageOpen,
  recordPageOpen,
} from "./pageOpens.ts"
import { createPcAudioSender } from "./pcAudioSender.ts"
import {
  applyPcAudioChange,
  canCaptureSystemAudio,
  canMuteLocalSpeakers,
  describePcAudioStatus,
  type PcAudioSettings,
} from "./pcAudioSettings.ts"
import { getIsReadyToRestartForUpdate } from "./selfUpdateRestart.ts"
import { listScanNetworks } from "./serverDiscovery.ts"
import { createSettingsWindow } from "./settingsWindow.ts"
import type { SettingsWindowPlacement } from "./settingsWindowPlacement.ts"
import { createSharedSignIn } from "./sharedSignIn.ts"
import { connectTrayClicks } from "./trayClicks.ts"
import { createWindowManager } from "./windowManager.ts"

const log = (message: string) => {
  console.info(`[castkit-desktop] ${message}`)
}

const saveDelay = 500
const quitTimeout = 5000

// The player is a program of its own. A packaged app has it beside its other
// resources (`forge.config.ts`); from source, `pnpm build:player` puts it in
// `player/bin`.
const playerProgram = `castkit-player${process.platform === "win32" ? ".exe" : ""}`
const readPlayerProgramPath = (distDirectory: string) =>
  process.env.CASTKIT_DESKTOP_PLAYER_FILE ??
  (app.isPackaged
    ? join(process.resourcesPath, playerProgram)
    : join(
        distDirectory,
        "..",
        "player",
        "bin",
        `${process.platform}-${process.arch}`,
        playerProgram,
      ))

const start = () => {
  migrateLaunchAtLogin()
  const distDirectory = __dirname
  const iconPath = join(distDirectory, "icon.png")
  const stateFilePath =
    process.env.CASTKIT_DESKTOP_STATE_FILE ??
    join(app.getPath("userData"), "desktop-state.json")

  const loaded = loadDesktopState(stateFilePath)
  if (loaded.problem) {
    log(loaded.problem)
  }
  const settings: {
    serverOrigin: string | null
    pcAudio: PcAudioSettings
    musicPlayer: MusicPlayerSettings
    settingsWindow: SettingsWindowPlacement | null
    pageOpens: PageOpen[]
  } = {
    serverOrigin: loaded.state.serverOrigin,
    pcAudio: loaded.state.pcAudio,
    musicPlayer: loaded.state.musicPlayer,
    settingsWindow: loaded.state.settingsWindow,
    pageOpens: loaded.state.pageOpens,
  }
  const saveTimer: {
    handle?: ReturnType<typeof setTimeout>
  } = {}
  const tray: { icon: Tray | null } = { icon: null }

  const readServerOrigin = () => settings.serverOrigin

  const saveNow = () => {
    clearTimeout(saveTimer.handle)
    const state: DesktopState = {
      version: 1,
      serverOrigin: settings.serverOrigin,
      windows: windowManager.readRecords(),
      pcAudio: settings.pcAudio,
      musicPlayer: settings.musicPlayer,
      settingsWindow: settings.settingsWindow,
      pageOpens: settings.pageOpens,
    }
    try {
      saveDesktopState({ filePath: stateFilePath, state })
    } catch (error) {
      log(
        `Could not save ${stateFilePath}: ${String(error)}`,
      )
    }
  }

  const refreshMenus = () => {
    const displays = readNamedDisplays()
    const isLaunchedAtLogin = readLaunchAtLogin()
    const entries = windowManager.readMenuEntries()
    tray.icon?.setContextMenu(
      Menu.buildFromTemplate(
        buildTrayMenu({
          entries,
          displays,
          isLaunchedAtLogin,
          pcAudio: {
            isSending: settings.pcAudio.isSending,
            isLocalSpeakersMuted:
              settings.pcAudio.isLocalSpeakersMuted,
            isLocalSpeakerMuteAvailable:
              canMuteLocalSpeakers({
                platform: process.platform,
                inputDeviceLabel:
                  settings.pcAudio.inputDeviceLabel,
              }),
            statusText: describePcAudioStatus(
              pcAudioSender.readStatus(),
            ),
          },
          musicPlayer: {
            isEnabled: settings.musicPlayer.isEnabled,
            statusText: describeMusicPlayerStatus({
              status: musicPlayer.readStatus(),
              name: settings.musicPlayer.name,
            }),
          },
          actions,
        }),
      ),
    )
    if (process.platform === "darwin") {
      const focusedWindow = BrowserWindow.getFocusedWindow()
      Menu.setApplicationMenu(
        Menu.buildFromTemplate(
          buildApplicationMenu({
            entry:
              entries.find(
                (entry) =>
                  focusedWindow !== null &&
                  windowManager.readBrowserWindow(
                    entry.id,
                  ) === focusedWindow,
              ) ?? null,
            displays,
            isLaunchedAtLogin,
            actions,
          }),
        ),
      )
      return
    }
    entries.forEach((entry) => {
      windowManager.readBrowserWindow(entry.id)?.setMenu(
        Menu.buildFromTemplate(
          buildWindowMenuBar({
            entry,
            displays,
            isLaunchedAtLogin,
            actions,
          }),
        ),
      )
    })
  }

  const saveSoon = () => {
    clearTimeout(saveTimer.handle)
    saveTimer.handle = setTimeout(saveNow, saveDelay)
  }

  const onRecordsChanged = () => {
    saveSoon()
    refreshMenus()
    settingsWindow.notifyChanged()
  }

  const pcAudioSender = createPcAudioSender({
    distDirectory,
    onStatusChanged: () => {
      refreshMenus()
      settingsWindow.notifyChanged()
    },
    log,
  })

  const changePcAudio = (change: unknown) => {
    const result = applyPcAudioChange({
      current: settings.pcAudio,
      change,
    })
    if ("error" in result) {
      return { isDone: false as const, error: result.error }
    }
    settings.pcAudio = result.settings
    pcAudioSender.apply(result.settings)
    saveNow()
    refreshMenus()
    settingsWindow.notifyChanged()
    return { isDone: true as const }
  }

  const musicPlayer = createMusicPlayer({
    programPath: readPlayerProgramPath(distDirectory),
    appVersion: app.getVersion(),
    onStatusChanged: () => {
      refreshMenus()
      settingsWindow.notifyChanged()
    },
    onControlsChanged: (controls) => {
      settings.musicPlayer = {
        ...settings.musicPlayer,
        ...controls,
      }
      saveSoon()
      settingsWindow.notifyChanged()
    },
    log,
  })

  const saveMusicPlayer = (change: unknown) => {
    const result = applyMusicPlayerChange({
      current: settings.musicPlayer,
      change,
      computerName: hostname(),
      createPlayerId: () => `castkit-${randomUUID()}`,
    })
    if ("error" in result) {
      return { isDone: false as const, error: result.error }
    }
    settings.musicPlayer = result.settings
    musicPlayer.apply(result.settings)
    saveNow()
    refreshMenus()
    settingsWindow.notifyChanged()
    return { isDone: true as const }
  }

  // Turning the player on is one click: with no address yet, find the server.
  const setMusicPlayerEnabled = async (
    isEnabled: boolean,
  ) => {
    if (!isEnabled || settings.musicPlayer.host !== "") {
      return saveMusicPlayer({ isEnabled })
    }
    const host = await findMusicAssistant({
      knownHosts: [settings.pcAudio.host],
      networks: listScanNetworks(networkInterfaces()),
    })
    return host === null
      ? {
          isDone: false as const,
          error:
            "No Music Assistant server answered on this network. Enter its address below.",
        }
      : saveMusicPlayer({ isEnabled, host })
  }

  const changeMusicPlayer = async (change: unknown) =>
    typeof change === "object" &&
    change !== null &&
    "isEnabled" in change &&
    typeof change.isEnabled === "boolean" &&
    Object.keys(change).length === 1
      ? setMusicPlayerEnabled(change.isEnabled)
      : saveMusicPlayer(change)

  const sharedSignIn = createSharedSignIn({
    readServerOrigin,
    log,
  })

  const windowManager = createWindowManager({
    readServerOrigin,
    preloadPath: join(distDirectory, "viewPreload.cjs"),
    iconPath,
    onRecordsChanged,
    onWindowMenu: ({ windowId, isAtCorner }) => {
      const entry = windowManager
        .readMenuEntries()
        .find((candidate) => candidate.id === windowId)
      const browserWindow =
        windowManager.readBrowserWindow(windowId)
      if (entry && browserWindow) {
        Menu.buildFromTemplate(
          buildWindowPopupMenu({
            entry,
            displays: readNamedDisplays(),
            actions,
          }),
        ).popup({
          window: browserWindow,
          ...(isAtCorner ? { x: 16, y: 16 } : {}),
        })
      }
    },
    attachSignIn: sharedSignIn.attach,
    detachSignIn: sharedSignIn.detach,
    log,
  })

  const settingsWindow = createSettingsWindow({
    distDirectory,
    iconPath,
    readServerOrigin,
    saveServerOrigin: (serverOrigin) => {
      if (serverOrigin === settings.serverOrigin) {
        return
      }
      settings.serverOrigin = serverOrigin
      void sharedSignIn.refresh().then(() => {
        if (settings.serverOrigin === serverOrigin) {
          windowManager.rebaseAll(serverOrigin)
          saveNow()
        }
      })
    },
    addWindow: ({ url, displayId, isFullScreen }) => {
      settings.pageOpens = recordPageOpen({
        pageOpens: settings.pageOpens,
        path: new URL(url).pathname,
        openedAt: Date.now(),
      })
      windowManager.add({
        id: createWindowId(),
        url,
        displayId,
        isFullScreen,
      })
    },
    readWindows: () =>
      windowManager.readMenuEntries().map((entry) => ({
        id: entry.id,
        title: entry.title,
        path: entry.path,
        displayId: entry.displayId,
        isAwayFromItsDisplay: entry.isAwayFromItsDisplay,
        isOpen: entry.isOpen,
      })),
    readPageOpens: () =>
      includeWindowPages({
        pageOpens: settings.pageOpens,
        windowPaths: windowManager
          .readMenuEntries()
          .map((entry) => entry.path),
      }),
    readPlacement: () => settings.settingsWindow,
    savePlacement: (placement) => {
      settings.settingsWindow = placement
      saveSoon()
    },
    openWindow: windowManager.open,
    removeWindow: windowManager.remove,
    readPcAudio: () => ({
      settings: settings.pcAudio,
      status: pcAudioSender.readStatus(),
      isSystemAudioCapturable: canCaptureSystemAudio(
        process.platform,
      ),
      computerAddresses: Object.values(networkInterfaces())
        .flat()
        .filter(
          (address) =>
            address !== undefined &&
            address.family === "IPv4" &&
            !address.internal,
        )
        .map((address) => address?.address ?? ""),
    }),
    changePcAudio,
    readMusicPlayer: () => ({
      settings: settings.musicPlayer,
      status: musicPlayer.readStatus(),
    }),
    changeMusicPlayer,
    listSoundOutputs: musicPlayer.listOutputs,
  })

  const actions: MenuActions = {
    openSettings: settingsWindow.open,
    identifyDisplays,
    openWindow: windowManager.open,
    toggleFullScreen: windowManager.toggleFullScreen,
    reload: windowManager.reload,
    zoom: windowManager.zoom,
    moveToDisplay: windowManager.moveToDisplay,
    removeWindow: windowManager.remove,
    setLaunchAtLogin: (isLaunchedAtLogin) => {
      writeLaunchAtLogin(isLaunchedAtLogin)
      refreshMenus()
    },
    // With nowhere to send yet, the switch opens the settings instead.
    setPcAudioSending: (isSending) => {
      if (isSending && settings.pcAudio.host === "") {
        settingsWindow.open()
        refreshMenus()
        return
      }
      changePcAudio({ isSending })
    },
    setPcAudioLocalSpeakersMuted: (
      isLocalSpeakersMuted,
    ) => {
      changePcAudio({ isLocalSpeakersMuted })
    },
    // A server that cannot be found needs an address, so open the settings.
    setMusicPlayerEnabled: (isEnabled) => {
      void setMusicPlayerEnabled(isEnabled).then(
        (result) => {
          if (!result.isDone) {
            settingsWindow.open()
            refreshMenus()
          }
        },
      )
    },
    quit: () => {
      app.quit()
    },
  }

  ipcMain.on(viewChannel, (event, view: unknown) => {
    windowManager.reportView({
      webContents: event.sender,
      view:
        typeof view === "string" && view.length <= 200
          ? view
          : null,
    })
  })

  const finishBeforeQuit = () => {
    saveNow()
    pcAudioSender.stop()
    musicPlayer.stop()
    windowManager.beginQuit()
  }
  app.on("before-quit", () => {
    finishBeforeQuit()
    // The state is saved, so nothing is lost by ending the process. A quit
    // that does not finish leaves a CastKit with no windows that holds the
    // single-instance lock, so the next start does nothing; on Windows the
    // desktop-v0.4.0 release smoke run waited 30 minutes for one.
    setTimeout(() => {
      log(
        `Quitting took over ${quitTimeout} ms, so CastKit ends now.`,
      )
      musicPlayer.endStopping()
      app.exit(0)
    }, quitTimeout).unref()
  })
  // An update replaces the app next, so no part of it may still run.
  app.on("quit", musicPlayer.endStopping)
  // Windows does not raise `before-quit` when the session ends at sign-out
  // or shutdown, so save there too: `session-end` on Windows, `shutdown` on
  // the other platforms.
  powerMonitor.on("shutdown", finishBeforeQuit)
  app.on(
    "browser-window-created",
    (_event, browserWindow) => {
      browserWindow.on("session-end", finishBeforeQuit)
    },
  )

  // The tray keeps the app running with every window closed.
  app.on("window-all-closed", () => undefined)

  // Starting CastKit again (the Start menu, the desktop shortcut) opens
  // every closed window and the settings window, where any window can be
  // opened or removed.
  const reopenEverything = () => {
    windowManager
      .readMenuEntries()
      .filter((entry) => !entry.isOpen)
      .forEach((entry) => {
        windowManager.open(entry.id)
      })
    settingsWindow.open()
  }
  app.on("second-instance", reopenEverything)
  // macOS does not start a second instance: a click on the Dock icon or
  // opening the app again raises `activate` on the running one. It also
  // fires at the first launch, so it only brings up the settings window,
  // and only when nothing is showing; closed windows stay closed.
  app.on("activate", (_event, hasVisibleWindows) => {
    if (!hasVisibleWindows) {
      settingsWindow.open()
    }
  })
  // The macOS menu bar belongs to whichever window has the focus.
  if (process.platform === "darwin") {
    app.on("browser-window-focus", refreshMenus)
  }

  const onDisplaysChanged = () => {
    windowManager.returnWindowsToDisplays()
    refreshMenus()
    settingsWindow.notifyChanged()
  }
  screen.on("display-added", onDisplaysChanged)
  screen.on("display-removed", onDisplaysChanged)
  screen.on("display-metrics-changed", onDisplaysChanged)

  // `tray.png` is 16 px and `tray@2x.png` beside it is 32 px; Electron picks
  // the sharper one on a high-density display by itself.
  tray.icon = new Tray(
    nativeImage.createFromPath(
      join(distDirectory, "tray.png"),
    ),
  )
  tray.icon.setToolTip("CastKit")
  connectTrayClicks({
    tray: tray.icon,
    platform: process.platform,
    openSettings: settingsWindow.open,
  })

  loaded.state.windows.forEach(windowManager.restore)
  pcAudioSender.apply(settings.pcAudio)
  musicPlayer.apply(settings.musicPlayer)
  // The connection did not survive the sleep, but it can look open for
  // minutes, and Music Assistant would show no player here until it closed.
  powerMonitor.on("resume", musicPlayer.reconnect)
  refreshMenus()
  // A Windows install made by Setup.exe updates itself from the
  // `desktop-v*` GitHub releases and restarts into the update when
  // nobody is using the computer. Elsewhere this fetches nothing; see
  // docs/decisions/2026-11-28-the-desktop-app-updates-itself-and-restarts-when-the-computer-is-idle.md.
  //
  // The session lock comes from Windows' lock and unlock notifications.
  // `getSystemIdleState` also says "locked" while a screen saver runs,
  // which a person may dismiss without signing in.
  let isSessionLocked = false

  powerMonitor.on("lock-screen", () => {
    isSessionLocked = true
  })
  powerMonitor.on("unlock-screen", () => {
    isSessionLocked = false
  })
  startSelfUpdate({
    app,
    autoUpdater,
    getIsReadyToRestart: () =>
      getIsReadyToRestartForUpdate({
        idleSeconds: powerMonitor.getSystemIdleTime(),
        isLocked: isSessionLocked,
        isSendingPcAudio: settings.pcAudio.isSending,
        isPlayingMusic:
          musicPlayer.readStatus().kind === "playing",
      }),
    log,
    owner: "Sawtaytoes",
    repo: "castkit",
    // `MakerSquirrel`'s `name` in forge.config.ts.
    squirrelPackageId: "castkit",
    tagPrefix: "desktop-v",
  })
  if (
    settings.serverOrigin === null ||
    loaded.state.windows.every((record) => record.isClosed)
  ) {
    settingsWindow.open()
  }
}

if (isSquirrelStartup) {
  // The Squirrel installer runs the app once to create its shortcuts; that
  // run must exit without opening windows.
  app.quit()
} else if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on("web-contents-created", (_event, webContents) => {
    webContents.on("will-attach-webview", (event) => {
      event.preventDefault()
    })
  })
  void app.whenReady().then(start)
}
