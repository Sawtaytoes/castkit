import { randomBytes } from "node:crypto"
import type {
  ChannelSnapshot,
  ViewDefinition,
} from "@castkit/sdk/contracts"
import { selectPanelData } from "@castkit/sdk/panelSelection"
import type { MqttPublisher } from "@castkit/shared/mqtt/publisher"
import {
  getEffectiveRepaint,
  getTemporaryViewSeconds,
} from "@castkit/shared/panels/repaint"
import { resolveDeviceView } from "@castkit/shared/views/deviceViewOverrides"
import { readLocalDisplayTarget } from "@castkit/shared/views/localDisplayTarget"
import type {
  BrowserDeviceConfig,
  ConfiguredDevice,
} from "../config/env.ts"
import { getRepaintForDevice } from "../views/viewsForDevice.ts"
import { createChannelHub } from "./channelHub.ts"
import { createCookingSessions } from "./cookingSessions.ts"
import { createDeviceOverrides } from "./deviceOverrides.ts"
import { createDeviceTests } from "./deviceTests.ts"
import { getDisplayCompatibility } from "./displayCompatibility.ts"
import { createPausedMusic } from "./pausedMusic.ts"
import { createPlatformAccess } from "./platformAccess.ts"
import { createPlatformStore } from "./platformStore.ts"
import { createPluginRuntime } from "./pluginRuntime.ts"
import type { createPluginPackageManager } from "./plugins/pluginPackages.ts"
import { createScanActivity } from "./scanActivity.ts"
import { createScreenController } from "./screenController.ts"
import { createSourceRuntime } from "./sourceRuntime.ts"
import { validateDeviceViewOverrides } from "./validateDeviceViewOverrides.ts"

/** Create the common runtime used by management, browser screens, and automation. */
export const createPlatform = async ({
  file,
  apiToken,
  publisher,
  publicUrl = "",
  topicPrefix = "castkit",
  discoveryPrefix = "homeassistant",
  devices = [],
  browserDevices = [],
  pluginManager,
}: {
  file?: string
  pluginManager?: ReturnType<
    typeof createPluginPackageManager
  >
  apiToken?: string
  publisher: MqttPublisher
  publicUrl?: string
  topicPrefix?: string
  discoveryPrefix?: string
  devices?: readonly ConfiguredDevice[]
  browserDevices?: readonly BrowserDeviceConfig[]
}) => {
  const store = createPlatformStore({ file })
  const getViewForDevice = ({
    view,
    deviceId,
  }: {
    view: ViewDefinition
    deviceId?: string
  }) =>
    resolveDeviceView({
      view,
      overrides: deviceId
        ? [...devices, ...browserDevices].find(
            (device) => device.id === deviceId,
          )?.viewOverrides
        : undefined,
    })
  const getConfiguredViews = () =>
    store.get().views.concat(
      [...devices, ...browserDevices].flatMap((device) =>
        store
          .get()
          .views.filter((view) =>
            Object.hasOwn(
              device.viewOverrides ?? {},
              view.id,
            ),
          )
          .map((view) =>
            getViewForDevice({ view, deviceId: device.id }),
          ),
      ),
    )
  const pluginRuntime = await createPluginRuntime({
    file,
    store,
    manager: pluginManager,
    onChanged: async () => {
      await runtime.configure({
        sources: store.get().sources,
        channels: store.get().channels,
      })
      notify()
    },
    validateCatalog: (candidateCatalog) => {
      validateDeviceViewOverrides({
        definitions: [...devices, ...browserDevices],
        views: store.get().views,
        channels: store.get().channels,
        catalog: candidateCatalog,
      })
      Object.entries(store.get().deviceScreens).forEach(
        ([deviceId, screenId]) => {
          const display = getDeviceProperties(deviceId)
          const screen = store
            .get()
            .screens.find((item) => item.id === screenId)
          if (!display || !screen) return
          screen.viewIds.forEach((viewId) => {
            const view = store
              .get()
              .views.find((item) => item.id === viewId)
            if (!view) return
            const result = getDisplayCompatibility({
              view: getViewForDevice({ view, deviceId }),
              catalog: candidateCatalog,
              display,
            })
            if (!result.isCompatible)
              throw new Error(result.reasons.join(" "))
          })
        },
      )
    },
  })
  const catalog = pluginRuntime.catalog
  validateDeviceViewOverrides({
    definitions: [...devices, ...browserDevices],
    views: store.get().views,
    channels: store.get().channels,
    catalog,
  })
  const hub = createChannelHub({
    contracts: catalog.contracts,
  })
  // Subscribed before `notify`, so a pause is recorded before any snapshot
  // is rebuilt from it; its expiry re-sends every snapshot.
  const pausedMusic = createPausedMusic({
    onExpire: () => notify(),
  })
  hub.subscribe(pausedMusic.observe)
  const scanActivity = createScanActivity({
    getViews: getConfiguredViews,
    onExpire: () => notify(),
  })
  hub.subscribe(scanActivity.observe)
  const renderKey = randomBytes(32).toString("hex")
  const access = createPlatformAccess({
    store,
    apiToken,
    renderKey,
  })
  const screens = createScreenController({ store })
  const deviceOverrides = createDeviceOverrides()
  const listeners = new Set<() => void>()
  const notify = () =>
    listeners.forEach((listener) => {
      listener()
    })
  const cooking = createCookingSessions({
    file: file ? `${file}.recipes.json` : undefined,
    onChanged: notify,
  })
  const deviceTests = createDeviceTests({
    onChanged: notify,
  })
  const runtime = createSourceRuntime({
    hub,
    catalog,
    historyFile: file ? `${file}.history.json` : undefined,
    getSecrets: (sourceId: string) =>
      store.get().secrets[sourceId] ?? {},
    mqtt: publisher.isEnabled
      ? {
          subscribe: (topic: string) =>
            publisher.subscribe({
              topics: [topic],
              handler: () => {},
            }),
          publish: publisher.publish,
        }
      : undefined,
  })
  const announcedScreens = new Set<string>()
  const announceScreens = async () => {
    await Promise.all(
      Array.from(announcedScreens)
        .filter(
          (id) =>
            !store
              .get()
              .screens.some((screen) => screen.id === id),
        )
        .map(async (id) => {
          await publisher.publish({
            topic: `${discoveryPrefix}/select/castkit_screen_${id}/view/config`,
            payload: "",
            isRetained: true,
          })
          announcedScreens.delete(id)
        }),
    )
    return Promise.all(
      store.get().screens.map(async (screen) => {
        announcedScreens.add(screen.id)
        const stateTopic = `${topicPrefix}/screens/${screen.id}/view/state`
        await publisher.publish({
          topic: `${discoveryPrefix}/select/castkit_screen_${screen.id}/view/config`,
          payload: JSON.stringify({
            name: "View",
            unique_id: `castkit_screen_${screen.id}_view`,
            command_topic: `${topicPrefix}/screens/${screen.id}/view/set`,
            state_topic: stateTopic,
            options: screen.viewIds,
            device: {
              identifiers: [`castkit_screen_${screen.id}`],
              name: screen.name,
              manufacturer: "CastKit",
              model: "Browser screen",
              configuration_url: `${publicUrl}/screen/${screen.id}`,
            },
          }),
          isRetained: true,
        })
        await publisher.publish({
          topic: stateTopic,
          payload: screens.getActiveViewId(screen),
          isRetained: true,
        })
      }),
    )
  }
  const refresh = async () => {
    await runtime.configure({
      sources: store.get().sources,
      channels: store.get().channels,
    })
    scanActivity.refresh(hub.list())
    notify()
    await announceScreens()
  }
  hub.subscribe(notify)
  screens.subscribe(() => {
    notify()
    void announceScreens().catch((error) =>
      console.error(
        "[platform] MQTT screen update failed",
        error,
      ),
    )
  })
  deviceOverrides.subscribe(notify)
  await publisher.subscribe({
    topics: [`${topicPrefix}/screens/+/view/set`],
    handler: async (message) => {
      runtime.handleMqttMessage(message)
      const prefix = `${topicPrefix}/screens/`
      if (
        !message.topic.startsWith(prefix) &&
        message.topic.startsWith(`${topicPrefix}/`) &&
        message.topic.endsWith("/view/set")
      ) {
        const deviceId = message.topic.slice(
          topicPrefix.length + 1,
          -"/view/set".length,
        )
        const screenId = store.get().deviceScreens[deviceId]
        const screen = store
          .get()
          .screens.find((item) => item.id === screenId)
        const slug = message.payload
          .toLowerCase()
          .replaceAll(" ", "-")
        const candidates = store
          .get()
          .views.filter(
            (view) =>
              screen?.viewIds.includes(view.id) &&
              (view.id === message.payload ||
                view.name === message.payload ||
                (view.panels.length === 1 &&
                  view.panels[0]?.specId === slug)),
          )
        if (screenId && candidates.length === 1)
          screens.select({
            screenId,
            viewId: candidates[0]?.id,
          })
      }
      if (
        !message.topic.startsWith(prefix) ||
        !message.topic.endsWith("/view/set")
      )
        return
      const screenId = message.topic.slice(
        prefix.length,
        -"/view/set".length,
      )
      try {
        const request = message.payload.startsWith("{")
          ? JSON.parse(message.payload)
          : { viewId: message.payload }
        screens.select({ screenId, ...request })
      } catch (error) {
        console.warn(
          "[platform] Ignored invalid screen command",
          error instanceof Error
            ? error.message
            : "invalid JSON",
        )
      }
    },
  })
  // The broker hands every message to every handler, so this one filters its
  // own topic, as the screen handler above does.
  const overrideSuffix = "/override/set"
  await publisher.subscribe({
    topics: [`${topicPrefix}/+${overrideSuffix}`],
    handler: async (message) => {
      if (
        !message.topic.startsWith(`${topicPrefix}/`) ||
        !message.topic.endsWith(overrideSuffix)
      )
        return
      const deviceId = message.topic.slice(
        topicPrefix.length + 1,
        -overrideSuffix.length,
      )
      if (!deviceId || deviceId.includes("/")) return
      try {
        showOnDevice({
          deviceId,
          ...JSON.parse(message.payload),
        })
      } catch (error) {
        console.warn(
          `[platform] Ignored display override for ${deviceId}`,
          error instanceof Error
            ? error.message
            : "invalid JSON",
        )
      }
    },
  })
  await publisher.subscribe({
    topics: [`${topicPrefix}/+/override/clear`],
    handler: async (message) => {
      if (
        !message.topic.startsWith(`${topicPrefix}/`) ||
        !message.topic.endsWith("/override/clear")
      )
        return
      const deviceId = message.topic.slice(
        topicPrefix.length + 1,
        -"/override/clear".length,
      )
      if (!deviceId || deviceId.includes("/")) return
      try {
        const request = JSON.parse(message.payload)
        if (typeof request.viewId !== "string")
          throw new Error("Invalid display override view")
        deviceOverrides.clear({
          deviceId,
          viewId: request.viewId,
          overrideId: request.overrideId,
        })
      } catch (error) {
        console.warn(
          "[platform] Ignored invalid override dismissal",
          error instanceof Error
            ? error.message
            : "invalid JSON",
        )
      }
    },
  })
  const getDeviceProperties = (deviceId: string) => {
    const device = [...devices, ...browserDevices].find(
      (item) => item.id === deviceId,
    )
    if (!device) return undefined
    const isBrowserDevice = browserDevices.some(
      (item) => item.id === deviceId,
    )
    return {
      width: device.width,
      height: device.height,
      repaint: getRepaintForDevice({
        ...device,
        isBrowserDevice,
      }),
      power:
        ("power" in device ? device.power : undefined) ??
        "wired",
      delivery: isBrowserDevice
        ? ("browser" as const)
        : ("image" as const),
      hasTouch:
        "hasTouch" in device
          ? Boolean(device.hasTouch)
          : false,
      hasViewDrawer:
        "hasViewDrawer" in device
          ? Boolean(device.hasViewDrawer)
          : false,
      contrast:
        deviceTests.get(deviceId)?.contrast ??
        ("contrast" in device
          ? device.contrast
          : "standard"),
      colorMode:
        "colorMode" in device
          ? device.colorMode
          : device.color,
      isBrowserDevice,
    }
  }
  const getTarget = ({
    kind,
    id,
    deviceId,
  }: {
    kind: "view" | "screen"
    id: string
    deviceId?: string
  }) => {
    if (kind === "view") {
      const recipe = cooking.view(id)
      if (recipe) return recipe
    }
    const screen =
      kind === "screen"
        ? store.get().screens.find((item) => item.id === id)
        : undefined
    const viewId =
      kind === "screen"
        ? screen && screens.getActiveViewId(screen)
        : id
    const view = store
      .get()
      .views.find((item) => item.id === viewId)
    return view && (kind !== "screen" || screen)
      ? {
          view: getViewForDevice({ view, deviceId }),
          screen,
        }
      : null
  }
  /** The distinct sizes of the displays a screen is assigned to. */
  const listScreenDisplaySizes = (screenId: string) => [
    ...new Map(
      Object.entries(store.get().deviceScreens)
        .filter(([, assigned]) => assigned === screenId)
        .map(([deviceId]) => getDeviceProperties(deviceId))
        .filter((display) => display !== undefined)
        .map(({ width, height }) => [
          `${width}x${height}`,
          { width, height },
        ]),
    ).values(),
  ]
  /**
   * What a physical display shows through the platform: a temporary view
   * first, then its assigned screen. `undefined` means its own view system.
   */
  const getDeviceTarget = (
    deviceId: string,
  ):
    | {
        kind: "view" | "screen"
        id: string
        navigationId?: string
      }
    | undefined => {
    const override = deviceOverrides.getActive(deviceId)
    const test = deviceTests.get(deviceId)
    if (
      test &&
      (!override || override.priority < 60) &&
      getTarget({ ...test.target, deviceId })
    )
      return test.target
    const viewId = override?.viewId
    if (
      viewId &&
      store.get().views.some((view) => view.id === viewId)
    )
      return {
        kind: "view",
        id: viewId,
        ...(override?.navigationId
          ? { navigationId: override.navigationId }
          : {}),
      }
    const recipe = cooking.getForDevice(deviceId)
    if (recipe)
      return { kind: "view", id: cooking.targetId(recipe) }
    const display = getDeviceProperties(deviceId)
    const repaint = display && getEffectiveRepaint(display)
    const timerView =
      (repaint === "instant" || repaint === "fast") &&
      store
        .get()
        .views.map((view) =>
          getViewForDevice({ view, deviceId }),
        )
        .find((view) =>
          view.panels.some((panel) => {
            if (
              panel.specId !== "timers" ||
              typeof panel.settings.automaticDeviceIds !==
                "string" ||
              !panel.settings.automaticDeviceIds
                .split(",")
                .map((id) => id.trim())
                .includes(deviceId)
            )
              return false
            const channel = panel.bindings.data
              ? hub.get(panel.bindings.data)
              : undefined
            if (
              channel?.type !== "entities.v1" ||
              !channel.data
            )
              return false
            const selected = selectPanelData({
              ...panel,
              data: channel.data,
            }) as {
              entities: {
                state: string
                attributes: Record<string, unknown>
              }[]
            }
            // A cancelled timer in its undo window keeps the view up,
            // so its Undo card stays on screen until the window closes.
            return selected?.entities?.some(
              (entity) =>
                entity.state === "paused" ||
                (entity.state === "active" &&
                  Date.parse(
                    String(entity.attributes.finishes_at),
                  ) > Date.now()) ||
                (entity.state === "canceling" &&
                  Date.parse(
                    String(entity.attributes.cancels_at),
                  ) > Date.now()),
            )
          }),
        )
    if (timerView) return { kind: "view", id: timerView.id }
    const screenId = store.get().deviceScreens[deviceId]
    return screenId
      ? { kind: "screen", id: screenId }
      : undefined
  }
  const navigationReader: {
    read?: (deviceId: string) =>
      | {
          url: string
          zoom?: number
          isAvailable?: boolean
        }
      | undefined
  } = {}
  const captureReader: {
    read?: (token: string) =>
      | {
          deviceId: string
          target: { kind: "view" | "screen"; id: string }
        }
      | undefined
  } = {}
  const getDeviceForegroundTarget = ({
    deviceId,
    origin,
  }: {
    deviceId: string
    origin: string
  }) => {
    const assigned = getDeviceTarget(deviceId)
    if (assigned) {
      return assigned
    }
    try {
      return (
        readLocalDisplayTarget({
          view: navigationReader.read?.(deviceId),
          origin: publicUrl || origin,
          baseUrl: new URL(
            `/d/${encodeURIComponent(deviceId)}`,
            publicUrl || origin,
          ).href,
        }) ?? undefined
      )
    } catch {
      return undefined
    }
  }
  /**
   * Put a view on one display for a while, whatever it normally shows.
   *
   * The display must be able to draw the view, and the time is the display's
   * to set: see `getTemporaryViewSeconds`. Returns the seconds granted.
   */
  const showOnDevice = ({
    deviceId,
    viewId,
    durationSeconds,
    priority,
    navigationId,
    overrideId,
  }: {
    deviceId: string
    viewId: unknown
    durationSeconds: unknown
    priority?: unknown
    navigationId?: unknown
    overrideId?: unknown
  }) => {
    const display = getDeviceProperties(deviceId)
    if (!display) throw new Error("Unknown display")
    const savedView = store
      .get()
      .views.find((item) => item.id === viewId)
    if (!savedView) throw new Error("Unknown view")
    const view = getViewForDevice({
      view: savedView,
      deviceId,
    })
    if (
      typeof durationSeconds !== "number" ||
      !(durationSeconds > 0) ||
      (navigationId !== undefined &&
        (typeof navigationId !== "string" ||
          navigationId.length === 0 ||
          navigationId.length > 128)) ||
      (priority !== undefined &&
        typeof priority !== "number")
    )
      throw new Error(
        "Invalid display override duration or priority",
      )
    const compatibility = getDisplayCompatibility({
      view,
      catalog,
      display,
    })
    if (!compatibility.isCompatible)
      throw new Error(compatibility.reasons.join(" "))
    const seconds = getTemporaryViewSeconds({
      repaint: compatibility.capabilities.repaint,
      requestedSeconds: durationSeconds,
    })
    if (seconds === undefined)
      throw new Error(
        "A super-slow display does not take a temporary view.",
      )
    deviceOverrides.show({
      deviceId,
      viewId: view.id,
      durationSeconds: seconds,
      priority,
      overrideId,
      ...(typeof navigationId === "string"
        ? { navigationId }
        : {}),
    })
    const previous =
      store.get().deviceRecentViews?.[deviceId] ?? []
    const recent = [
      view.id,
      ...previous.filter((id) => id !== view.id),
    ].slice(0, 8)
    if (
      JSON.stringify(previous) !== JSON.stringify(recent)
    ) {
      store.update((state) => ({
        ...state,
        deviceRecentViews: {
          ...state.deviceRecentViews,
          [deviceId]: recent,
        },
      }))
      notify()
    }
    return seconds
  }
  const testOnDevice = ({
    deviceId,
    target,
    durationSeconds,
    contrast,
  }: {
    deviceId: string
    target: { kind: "view" | "screen"; id: string }
    durationSeconds: number
    contrast?: "standard" | "darker" | "high"
  }) => {
    const display = getDeviceProperties(deviceId)
    if (!display) throw new Error("Unknown display")
    const resolved = getTarget({ ...target, deviceId })
    if (!resolved) throw new Error("Unknown screen or view")
    if (
      !Number.isFinite(durationSeconds) ||
      durationSeconds < 1 ||
      durationSeconds > 3600
    )
      throw new Error(
        "Test duration must be between 1 second and 1 hour",
      )
    const viewIds = resolved.screen?.viewIds ?? [
      resolved.view.id,
    ]
    const durations = viewIds.map((viewId) => {
      const savedView = store
        .get()
        .views.find((item) => item.id === viewId)
      if (!savedView)
        throw new Error(
          "The screen contains an unknown view",
        )
      const view = getViewForDevice({
        view: savedView,
        deviceId,
      })
      const compatibility = getDisplayCompatibility({
        view,
        catalog,
        display,
      })
      if (!compatibility.isCompatible)
        throw new Error(compatibility.reasons.join(" "))
      const seconds = getTemporaryViewSeconds({
        repaint: compatibility.capabilities.repaint,
        requestedSeconds: durationSeconds,
      })
      if (seconds === undefined)
        throw new Error(
          "A super-slow display does not take a temporary test.",
        )
      return seconds
    })
    return deviceTests.start({
      deviceId,
      target,
      durationSeconds: Math.max(...durations),
      contrast,
    })
  }
  const channelsForView = (view: ViewDefinition) =>
    Object.fromEntries(
      Array.from(
        new Set(
          view.panels.flatMap((panel) =>
            Object.values(panel.bindings),
          ),
        ),
      ).map((channelId) => [
        channelId,
        cooking.channel(channelId) ??
          hub.get(channelId) ?? {
            id: channelId,
            type: "unknown",
            data: null,
            status: "waiting",
          },
      ]),
    ) as Record<string, ChannelSnapshot>
  await refresh()
  // A broker that is down at startup drops the announcement `refresh` just
  // made, so announce the screens again when it first answers.
  if (publisher.isEnabled) {
    void publisher
      .whenConnected()
      .then(() => announceScreens())
      .catch((error: unknown) =>
        console.error(
          "[platform] MQTT screen announcement failed",
          error,
        ),
      )
  }
  const getDevicePreloadViewIds = (deviceId: string) => {
    if (!getDeviceProperties(deviceId)) return []
    const screenId = store.get().deviceScreens[deviceId]
    const screen = store
      .get()
      .screens.find((item) => item.id === screenId)
    return [
      ...new Set([
        ...(store.get().deviceRecentViews?.[deviceId] ??
          []),
        ...(screen?.viewIds ?? []),
      ]),
    ]
      .filter((id) => {
        const view = store
          .get()
          .views.find((item) => item.id === id)
        const display = getDeviceProperties(deviceId)
        return (
          view &&
          display &&
          getDisplayCompatibility({
            view: getViewForDevice({ view, deviceId }),
            display,
            catalog,
          }).isCompatible
        )
      })
      .slice(0, 8)
  }
  const getIsAssignedDeviceView = ({
    deviceId,
    viewId,
    origin,
  }: {
    deviceId: string
    viewId: string
    origin: string
  }) => {
    const device = browserDevices.find(
      (item) => item.id === deviceId,
    )
    if (!device) return false
    if (getDevicePreloadViewIds(deviceId).includes(viewId))
      return true
    const screenId = store.get().deviceScreens[deviceId]
    if (
      store
        .get()
        .screens.find((screen) => screen.id === screenId)
        ?.viewIds.includes(viewId)
    )
      return true
    return device.externalViews.some((view) => {
      if (view.zoom) return false
      try {
        const url = new URL(view.url)
        const expectedOrigin = publicUrl
          ? new URL(publicUrl).origin
          : origin
        return (
          url.origin === expectedOrigin &&
          !url.search &&
          !url.hash &&
          url.pathname.replace(/\/$/, "") ===
            `/view/${encodeURIComponent(viewId)}`
        )
      } catch {
        return false
      }
    })
  }
  const validateDeviceViews = ({
    definitions = [...devices, ...browserDevices],
    views = store.get().views,
    channels = store.get().channels,
  } = {}) =>
    validateDeviceViewOverrides({
      definitions,
      views,
      channels,
      catalog,
    })
  return {
    validateDeviceViews,
    getViewForDevice,
    getConfiguredViews,
    refreshDeviceViews: () => {
      scanActivity.refresh(hub.list())
      notify()
    },
    cooking,
    publisher,
    publicUrl,
    topicPrefix,
    getDeviceProperties,
    getIsAssignedDeviceView,
    getDevicePreloadViewIds,
    pluginRuntime,
    renderKey,
    store,
    catalog,
    hub,
    pausedMusic,
    access,
    screens,
    runtime,
    getTarget,
    getDeviceTarget,
    getDeviceForegroundTarget,
    listScreenDisplaySizes,
    /** Link live browser navigation after both runtimes are initialized. */
    setDeviceNavigationReader: (
      read: NonNullable<typeof navigationReader.read>,
    ) => {
      navigationReader.read = read
    },
    /** A capture grants reads of one destination, without granting a PIN session or actions. */
    getIsDeviceCaptureTarget: ({
      token,
      deviceId,
      kind,
      id,
    }: {
      token: string
      deviceId: string
      kind: "view" | "screen"
      id: string
    }) => {
      const capture = captureReader.read?.(token)
      return (
        capture?.deviceId === deviceId &&
        capture.target.kind === kind &&
        capture.target.id === id
      )
    },
    setDeviceCaptureReader: (
      read: NonNullable<typeof captureReader.read>,
    ) => {
      captureReader.read = read
    },
    showOnDevice,
    testOnDevice,
    deviceTests,
    deviceOverrides,
    channelsForView,
    refresh,
    notify,
    announceScreens,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    dispose: () => {
      const saved = runtime.dispose()
      screens.dispose()
      deviceOverrides.dispose()
      deviceTests.dispose()
      pausedMusic.dispose()
      scanActivity.dispose()
      hub.dispose()
      listeners.clear()
      return saved
    },
  }
}
/** Application-facing platform runtime. */
export type Platform = Awaited<
  ReturnType<typeof createPlatform>
>
