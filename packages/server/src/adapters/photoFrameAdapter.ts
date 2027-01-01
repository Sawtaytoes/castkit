import { resolveSafeArea } from "@castkit/core/panels/safeArea"
import {
  getIsPhotoView,
  type ViewName,
} from "@castkit/shared/views/viewNames"
import { timer } from "rxjs"
import type { ConfiguredDevice } from "../config/env.ts"
import {
  fetchFaceBoxes,
  fetchPreviewJpeg,
  type ImmichConfig,
  pickRandomAssetId,
  pickRandomAssetIds,
  resolvePersonIds,
} from "../immich/immichClient.ts"
import {
  composeDualPortrait,
  isPortraitImage,
  type PhotoFitMode,
  preparePhotoFrameImage,
} from "../immich/photoFrameImage.ts"
import type { DeviceConfigStore } from "../state/deviceConfigStore.ts"
import type { ViewDataStore } from "../state/viewDataStore.ts"

/** The dual-portrait (two-up) photo view. */
const DUAL_PHOTO_VIEW: ViewName = "Photo Frame (Duo)"

/** One photo fills the left half of the visible window beside an agenda. */
const PHOTO_AGENDA_VIEW: ViewName = "Photo Frame (Agenda)"

/** The final photo width inside a view's already-resolved visible window. */
export const getPhotoTargetWidth = ({
  viewName,
  contentWidth,
}: {
  viewName: ViewName
  contentWidth: number
}) =>
  viewName === PHOTO_AGENDA_VIEW
    ? Math.floor(contentWidth / 2)
    : contentWidth

/**
 * Whether a recompose must refetch rather than replay the photo history.
 *
 * The history remembers single assets, not the PAIR a dual-portrait frame is
 * built from, so replaying it on a Duo device could collapse a portrait pair
 * into one image. Duo makes a fresh selection and resolves its orientation-based
 * layout again. An empty history has nothing to replay.
 */
export const getShouldRefetchOnRecompose = ({
  activeView,
  historyLength,
}: {
  activeView: ViewName
  historyLength: number
}) => activeView === DUAL_PHOTO_VIEW || historyLength === 0

/**
 * How each photo view fits a single photo to the panel: the plain "Photo Frame"
 * letterboxes when faces don't fit; "(Fill)" and "(Duo)" fill the panel. (Duo
 * shows a single selected landscape photo, or pairs a selected portrait when
 * a second portrait is available.)
 */
const getPhotoFitMode = (
  viewName: ViewName,
): PhotoFitMode =>
  viewName === "Photo Frame" ? "letterbox" : "fill"

const TICK_MILLISECONDS = 60_000
const HISTORY_LIMIT = 20

/** White seam between the two photos in a dual-portrait composite, native px. */
const DUAL_PORTRAIT_GUTTER_PIXELS = 8

/**
 * Companion candidates are portrait-only. Three leaves room to skip the selected
 * primary and an asset whose recorded orientation disagrees with its preview.
 */
const DUAL_PORTRAIT_CANDIDATE_DRAW = 3

type PhotoHistory = {
  assetIds: readonly string[]
  cursorIndex: number
}

/**
 * The Immich photo-frame adapter. Each minute it looks at every device on a
 * Photo Frame view (any of the photo-view family) and, when the current photo
 * is older than the rotation interval (or missing), fetches a fresh
 * recency-weighted random photo matching the device's people and/or
 * smart-search query, fits it to the panel per the active view (letterbox /
 * fill / dual-portrait), stores it, and re-pushes the device. `refreshDevice`
 * also runs directly when the people or query config changes from Home
 * Assistant; `showNextPhoto` / `showPreviousPhoto` walk a per-device history
 * (the HA buttons).
 */
export const createPhotoFrameAdapter = ({
  immichConfig,
  getIntervalMinutes,
  getRecencyHalfLifeDays,
  getPeopleMinimum,
  devices,
  deviceConfigStore,
  viewDataStore,
  getActiveView,
  pushDevice,
}: {
  immichConfig: ImmichConfig
  /** Rotation interval for a device, minutes (resolved live from HA config). */
  getIntervalMinutes: (deviceId: string) => number
  /** Recency half-life for a device, days (resolved live from HA config). */
  getRecencyHalfLifeDays: (deviceId: string) => number
  /** Minimum of the configured people an asset must contain (1 = any). */
  getPeopleMinimum: (deviceId: string) => number
  devices: readonly ConfiguredDevice[]
  deviceConfigStore: DeviceConfigStore
  viewDataStore: ViewDataStore
  getActiveView: (deviceId: string) => ViewName
  pushDevice: (deviceId: string) => Promise<boolean>
}) => {
  const historyByDeviceId = new Map<string, PhotoHistory>()

  const getHistory = (deviceId: string): PhotoHistory =>
    historyByDeviceId.get(deviceId) ?? {
      assetIds: [],
      cursorIndex: -1,
    }

  /**
   * The size the photo must be composed at: the panel minus the mat, so the
   * whole picture lands inside the box the owner can actually see. The render
   * pipeline lays the view out at this same size and pads the mat margin with
   * white (`resolveSafeArea` + `renderDeviceImage`), so a photo composed here
   * maps one-to-one onto the visible window.
   */
  const resolvePhotoTargetSize = (
    device: ConfiguredDevice,
  ) => {
    const { contentWidth, contentHeight } = resolveSafeArea(
      {
        width: device.width,
        height: device.height,
        margin: deviceConfigStore.getMargin(device.id),
      },
    )
    const targetWidth = getPhotoTargetWidth({
      viewName: getActiveView(device.id),
      contentWidth,
    })
    return {
      targetWidth,
      targetHeight: contentHeight,
    }
  }

  const recordShownAsset = ({
    deviceId,
    assetId,
  }: {
    deviceId: string
    assetId: string
  }) => {
    const history = getHistory(deviceId)
    // Showing a new asset truncates any forward (redo) tail, then caps the
    // history at HISTORY_LIMIT by dropping the oldest entries.
    const trimmed = history.assetIds
      .slice(0, history.cursorIndex + 1)
      .concat(assetId)
    const capped = trimmed.slice(-HISTORY_LIMIT)
    historyByDeviceId.set(deviceId, {
      assetIds: capped,
      cursorIndex: capped.length - 1,
    })
  }

  /** Fetch + fit + store + push one specific asset for one device. */
  const showAsset = async ({
    device,
    assetId,
    personIds,
    fitMode,
    previewBytes,
  }: {
    device: ConfiguredDevice
    assetId: string
    personIds: readonly string[]
    fitMode: PhotoFitMode
    previewBytes?: Buffer
  }) => {
    const [jpegBytes, faceBoxes] = await Promise.all([
      previewBytes ??
        fetchPreviewJpeg({
          config: immichConfig,
          assetId,
        }),
      fetchFaceBoxes({
        config: immichConfig,
        assetId,
        personIds,
      }),
    ])
    const { png, mode } = await preparePhotoFrameImage({
      jpegBytes,
      ...resolvePhotoTargetSize(device),
      faceBoxes,
      fitMode,
      crop: deviceConfigStore.getPhotoCrop(device.id),
    })

    viewDataStore.setPhotoFrame({
      deviceId: device.id,
      data: {
        photoDataUri: `data:image/png;base64,${png.toString("base64")}`,
        assetId,
        fetchedAtMs: Date.now(),
      },
    })
    console.log(
      `[inkcast] photo frame ${device.id}: asset ${assetId.slice(0, 8)} [${mode}]`,
    )
    await pushDevice(device.id)
  }

  const getHasConfiguredSource = (deviceId: string) =>
    Boolean(
      deviceConfigStore.getPhotoPeople(deviceId) ||
        deviceConfigStore.getPhotoQuery(deviceId).trim(),
    )

  /**
   * Resolve the device's people + query config. Returns null when the device
   * has no photo source configured at all (nothing to show).
   */
  const resolvePhotoSource = async (deviceId: string) => {
    const peopleText =
      deviceConfigStore.getPhotoPeople(deviceId)
    const queryText = deviceConfigStore
      .getPhotoQuery(deviceId)
      .trim()
    if (!getHasConfiguredSource(deviceId)) {
      return null
    }

    const { personIds, unknownNames } = peopleText
      ? await resolvePersonIds({
          config: immichConfig,
          peopleText,
        })
      : { personIds: [], unknownNames: [] }
    if (unknownNames.length > 0) {
      console.error(
        `[inkcast] photo frame ${deviceId}: unknown Immich people: ${unknownNames.join(", ")}`,
      )
    }
    if (personIds.length === 0 && !queryText) {
      return null
    }

    return { personIds, queryText }
  }

  /**
   * Pair the selected portrait with a different portrait. Candidate metadata
   * is verified against its preview; a missing companion keeps the original
   * selection as a single full-panel photo. History records the primary asset.
   */
  const showDualPortrait = async ({
    device,
    source,
    primary,
  }: {
    primary: { assetId: string; jpegBytes: Buffer }
    device: ConfiguredDevice
    source: {
      personIds: readonly string[]
      queryText: string
    }
  }) => {
    const candidateAssetIds = await pickRandomAssetIds({
      config: immichConfig,
      personIds: source.personIds,
      query: source.queryText || undefined,
      recencyHalfLifeDays: getRecencyHalfLifeDays(
        device.id,
      ),
      peopleMinimum: getPeopleMinimum(device.id),
      count: DUAL_PORTRAIT_CANDIDATE_DRAW,
      isPortraitOnly: true,
    }).catch(() => [])

    const candidates = await Promise.all(
      candidateAssetIds
        .filter((assetId) => assetId !== primary.assetId)
        .map(async (assetId) => {
          try {
            const jpegBytes = await fetchPreviewJpeg({
              config: immichConfig,
              assetId,
            })
            return {
              assetId,
              jpegBytes,
              isPortrait: await isPortraitImage({
                jpegBytes,
              }),
            }
          } catch {
            return null
          }
        }),
    )
    const right = candidates.find(
      (candidate) => candidate?.isPortrait,
    )
    if (!right) return false
    const left = primary
    const [leftFaceBoxes, rightFaceBoxes] =
      await Promise.all([
        fetchFaceBoxes({
          config: immichConfig,
          assetId: left.assetId,
          personIds: source.personIds,
        }),
        fetchFaceBoxes({
          config: immichConfig,
          assetId: right.assetId,
          personIds: source.personIds,
        }),
      ])

    const { png, mode } = await composeDualPortrait({
      leftJpegBytes: left.jpegBytes,
      leftFaceBoxes,
      rightJpegBytes: right.jpegBytes,
      rightFaceBoxes,
      ...resolvePhotoTargetSize(device),
      gutterPixels: DUAL_PORTRAIT_GUTTER_PIXELS,
      crop: deviceConfigStore.getPhotoCrop(device.id),
    })

    viewDataStore.setPhotoFrame({
      deviceId: device.id,
      data: {
        photoDataUri: `data:image/png;base64,${png.toString("base64")}`,
        assetId: left.assetId,
        fetchedAtMs: Date.now(),
      },
    })
    console.log(
      `[inkcast] photo frame ${device.id}: assets ${left.assetId.slice(0, 8)} + ${right.assetId.slice(0, 8)} [${mode}]`,
    )
    recordShownAsset({
      deviceId: device.id,
      assetId: left.assetId,
    })
    await pushDevice(device.id)
    return true
  }

  /**
   * Fetch + crop + store + push a fresh random photo for the device. Returns
   * true only when a photo was actually pushed — false when nothing is
   * configured, nothing matched, or the fetch failed (so callers can decide
   * whether to fall back to the placeholder).
   */
  const refreshDevice = async (deviceId: string) => {
    const device = devices.find(
      (candidate) => candidate.id === deviceId,
    )
    if (!device) {
      return false
    }

    try {
      const source = await resolvePhotoSource(deviceId)
      if (!source) {
        return false
      }

      const activeView = getActiveView(deviceId)

      const assetId = await pickRandomAssetId({
        config: immichConfig,
        personIds: source.personIds,
        query: source.queryText || undefined,
        recencyHalfLifeDays:
          getRecencyHalfLifeDays(deviceId),
        peopleMinimum: getPeopleMinimum(deviceId),
      })
      if (!assetId) {
        console.error(
          `[inkcast] photo frame ${deviceId}: no assets match the configured people/query`,
        )
        return false
      }

      const effectiveRotation =
        deviceConfigStore.getRotationOverride(device.id) ??
        device.rotation
      const isWidthAxisHorizontal =
        effectiveRotation === 0 || effectiveRotation === 180
      // Measured on the VISIBLE box, not the panel: a deep mat on the left and
      // right is what decides whether two columns still fit side by side.
      const photoTargetSize = resolvePhotoTargetSize(device)
      const isDualPortrait =
        activeView === DUAL_PHOTO_VIEW &&
        photoTargetSize.targetWidth >
          photoTargetSize.targetHeight &&
        isWidthAxisHorizontal

      // Draw from the full matching pool first. Orientation decides the layout,
      // so landscape photos are never starved by a portrait-only companion pool.
      const previewBytes = isDualPortrait
        ? await fetchPreviewJpeg({
            config: immichConfig,
            assetId,
          })
        : undefined
      if (
        previewBytes &&
        (await isPortraitImage({ jpegBytes: previewBytes }))
      ) {
        const hasShownDual = await showDualPortrait({
          device,
          source,
          primary: { assetId, jpegBytes: previewBytes },
        })
        if (hasShownDual) return true
      }
      await showAsset({
        device,
        assetId,
        personIds: source.personIds,
        fitMode: getPhotoFitMode(activeView),
        previewBytes,
      })
      recordShownAsset({ deviceId, assetId })
      return true
    } catch (error) {
      console.error(
        `[inkcast] photo frame ${deviceId}: fetch failed`,
        error,
      )
      return false
    }
  }

  /**
   * Run when a device switches INTO the Photo Frame view. A cached photo is
   * shown immediately (the interval tick handles rotation); otherwise a fresh
   * one is fetched. Only when there is genuinely nothing to show — no photo
   * cached and no people/query configured (or the fetch failed) — does it push
   * the instructional placeholder. Exactly one push happens either way, so
   * ePaper never flashes the placeholder before the photo.
   */
  const showPhotoFrame = async ({
    deviceId,
    isForcedRefresh = false,
  }: {
    deviceId: string
    /**
     * Recompose even when a photo is cached — used when the user switches
     * between photo views (e.g. Photo Frame → Fill), where the cached PNG was
     * fit for the previous view and must be rebuilt for the new one.
     */
    isForcedRefresh?: boolean
  }) => {
    const current = viewDataStore.getPhotoFrame(deviceId)
    if (current && !isForcedRefresh) {
      await pushDevice(deviceId)
      return
    }

    const hasPushedPhoto = await refreshDevice(deviceId)
    if (!hasPushedPhoto) {
      await pushDevice(deviceId)
    }
  }

  /**
   * The first frame after a server start. The panel still holds the last photo
   * it was sent, and this server has none yet, so nothing is pushed until the
   * first photo is here. When that fetch fails, the minute tick tries again.
   * Only a device without people and query gets the placeholder.
   *
   * A paused device fetches its photo too: its push is dropped, but the switch
   * that resumes it pushes whatever is stored.
   */
  const showFirstPhoto = async (deviceId: string) => {
    if (
      viewDataStore.getPhotoFrame(deviceId) ||
      !getHasConfiguredSource(deviceId)
    ) {
      await pushDevice(deviceId)
      return
    }
    await refreshDevice(deviceId)
  }

  /**
   * Step through the per-device history; `next` past the end = new random.
   * Step 0 re-composes the photo already on screen, which is what a framing
   * knob wants: the owner nudges Crop and watches THAT picture re-cut, rather
   * than being handed a different one each time.
   */
  const navigateHistory = async ({
    deviceId,
    step,
  }: {
    deviceId: string
    step: -1 | 0 | 1
  }) => {
    const device = devices.find(
      (candidate) => candidate.id === deviceId,
    )
    if (!device) {
      return
    }

    const history = getHistory(deviceId)
    const targetIndex = history.cursorIndex + step
    if (
      step === 1 &&
      targetIndex > history.assetIds.length - 1
    ) {
      await refreshDevice(deviceId)
      return
    }
    if (
      targetIndex < 0 ||
      targetIndex > history.assetIds.length - 1
    ) {
      return
    }

    try {
      const source = await resolvePhotoSource(deviceId)
      await showAsset({
        device,
        assetId: history.assetIds[targetIndex],
        personIds: source?.personIds ?? [],
        fitMode: getPhotoFitMode(getActiveView(deviceId)),
      })
      historyByDeviceId.set(deviceId, {
        assetIds: history.assetIds,
        cursorIndex: targetIndex,
      })
    } catch (error) {
      console.error(
        `[inkcast] photo frame ${deviceId}: history navigation failed`,
        error,
      )
    }
  }

  const showNextPhoto = (deviceId: string) =>
    navigateHistory({ deviceId, step: 1 })
  const showPreviousPhoto = (deviceId: string) =>
    navigateHistory({ deviceId, step: -1 })

  /**
   * Re-cut the photo already on screen with the current settings. Used by the
   * crop knobs, which otherwise appear to do nothing: the composed PNG is
   * cached, so a re-push alone would show the old framing until the next photo
   * rotation. `getShouldRefetchOnRecompose` decides whether the history can be
   * replayed or a fresh photo is needed.
   */
  const recomposeCurrentPhoto = async (
    deviceId: string,
  ) => {
    if (
      getShouldRefetchOnRecompose({
        activeView: getActiveView(deviceId),
        historyLength: getHistory(deviceId).assetIds.length,
      })
    ) {
      await refreshDevice(deviceId)
      return
    }
    await navigateHistory({ deviceId, step: 0 })
  }

  const subscription = timer(
    TICK_MILLISECONDS,
    TICK_MILLISECONDS,
  ).subscribe(() => {
    devices
      .filter((device) =>
        getIsPhotoView(getActiveView(device.id)),
      )
      // A paused display would have its push dropped anyway; skipping here
      // means a dark room costs no Immich fetch either. On resume the switch's
      // onApplied pushes, and this tick refetches if the photo is by then stale.
      .filter((device) =>
        deviceConfigStore.getIsUpdatesEnabled(device.id),
      )
      .forEach((device) => {
        const current = viewDataStore.getPhotoFrame(
          device.id,
        )
        const isStale =
          !current ||
          Date.now() - current.fetchedAtMs >=
            getIntervalMinutes(device.id) * 60_000
        if (isStale) {
          void refreshDevice(device.id)
        }
      })
  })

  return {
    recomposeCurrentPhoto,
    refreshDevice,
    showFirstPhoto,
    showPhotoFrame,
    showNextPhoto,
    showPreviousPhoto,
    close: () => {
      subscription.unsubscribe()
    },
  }
}
