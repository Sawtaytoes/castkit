/** One camera still as the source sent it, kept so other pages can reuse it. */
type HeldStill = {
  status: number
  contentType: string
  body: Uint8Array<ArrayBuffer>
}

type Entry = {
  startedAt: number
  isSettled: boolean
  still: Promise<HeldStill>
}

/** Pages poll about once a second; a still this young is still that second's. */
const SHARED_WINDOW_MILLISECONDS = 900
/** A still larger than this is refused; a 4K JPEG is a few megabytes. */
const MAXIMUM_STILL_BYTES = 16 * 1024 * 1024

/**
 * The whole body of one still, refusing anything that is not a single picture.
 * A stream (an MJPEG `multipart/x-mixed-replace` body) never ends, so it is
 * cancelled rather than read.
 */
const readStill = async ({
  response,
  maximumBytes,
}: {
  response: Response
  maximumBytes: number
}): Promise<HeldStill> => {
  const contentType =
    response.headers.get("content-type") ?? ""
  if (!response.ok || !/^image\//i.test(contentType)) {
    await response.body?.cancel().catch(() => undefined)
    return {
      status: response.ok ? 502 : response.status,
      contentType,
      body: new Uint8Array(),
    }
  }
  const declared = Number(
    response.headers.get("content-length") ?? 0,
  )
  if (declared > maximumBytes) {
    await response.body?.cancel().catch(() => undefined)
    throw new Error("The camera still is too large.")
  }
  const body = new Uint8Array(await response.arrayBuffer())
  if (body.byteLength > maximumBytes)
    throw new Error("The camera still is too large.")
  return { status: response.status, contentType, body }
}

const abandonedOn = (signal: AbortSignal | undefined) =>
  new Promise<never>((_resolve, reject) => {
    if (!signal) return
    const abandon = () =>
      reject(
        signal.reason instanceof Error
          ? signal.reason
          : new Error("The request was abandoned."),
      )
    if (signal.aborted) {
      abandon()
      return
    }
    signal.addEventListener("abort", abandon, {
      once: true,
    })
  })

/**
 * Camera stills shared by every page that shows the same camera
 * (docs/decisions/2026-12-14-camera-alert-pages-share-one-camera-still-per-second.md).
 *
 * A camera alert page asks for a still about once a second, and every browser
 * kiosk and every image-stream worker's page shows the same camera. One request
 * to the source answers every page that asks while it is in flight or within
 * `windowMilliseconds` of when it started, so the source serves about one still
 * per camera per second however many pages watch. A failure is shared only with
 * the pages already waiting for it; the next page asks the source again.
 */
export const createSharedCameraStills = ({
  windowMilliseconds = SHARED_WINDOW_MILLISECONDS,
  maximumBytes = MAXIMUM_STILL_BYTES,
  now = Date.now,
}: {
  windowMilliseconds?: number
  maximumBytes?: number
  now?: () => number
} = {}) => {
  const entries = new Map<string, Entry>()
  const forget = (key: string, entry: Entry) => {
    if (entries.get(key) === entry) entries.delete(key)
  }
  const start = ({
    key,
    fetchStill,
  }: {
    key: string
    fetchStill: () => Promise<Response>
  }) => {
    const entry: Entry = {
      startedAt: now(),
      isSettled: false,
      still: fetchStill().then((response) =>
        readStill({ response, maximumBytes }),
      ),
    }
    entries.set(key, entry)
    entry.still.then(
      (still) => {
        entry.isSettled = true
        const remaining =
          windowMilliseconds - (now() - entry.startedAt)
        // A failure (an empty body) is shared only with the pages already waiting.
        if (still.body.byteLength === 0 || remaining <= 0) {
          forget(key, entry)
          return
        }
        setTimeout(
          () => forget(key, entry),
          remaining,
        ).unref()
      },
      () => {
        entry.isSettled = true
        forget(key, entry)
      },
    )
    return entry
  }
  return {
    /**
     * The newest shared still for `key`, asking the source with `fetchStill`
     * only when no request is in flight or young enough. `signal` abandons
     * this caller's wait and never the shared request.
     */
    read: async ({
      key,
      fetchStill,
      signal,
    }: {
      key: string
      fetchStill: () => Promise<Response>
      signal?: AbortSignal
    }) => {
      const held = entries.get(key)
      const entry =
        held &&
        (!held.isSettled ||
          now() - held.startedAt < windowMilliseconds)
          ? held
          : start({ key, fetchStill })
      const still = await Promise.race([
        entry.still,
        abandonedOn(signal),
      ])
      // The media route answers any failure with its own 502.
      if (still.body.byteLength === 0)
        return new Response(null, { status: 502 })
      return new Response(still.body, {
        status: still.status,
        headers: { "content-type": still.contentType },
      })
    },
    /** Stills held or in flight now, for tests. */
    size: () => entries.size,
  }
}

export type SharedCameraStills = ReturnType<
  typeof createSharedCameraStills
>
