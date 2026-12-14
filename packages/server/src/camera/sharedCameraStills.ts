/** One camera still as the source answered, kept so other pages can reuse it. */
type HeldStill = {
  status: number
  contentType: string
  body: Uint8Array<ArrayBuffer>
  /** Only a complete picture of a supported type is reused. */
  isKept: boolean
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
/** Past this many cameras at once, a request is answered without sharing. */
const MAXIMUM_ENTRIES = 64
/**
 * The picture types a camera still may be. The media route refuses anything
 * else for `kind=camera` with 415.
 */
export const isStillContentType = (contentType: string) =>
  /^image\/(jpeg|png|webp|gif|avif|svg\+xml)\b/i.test(
    contentType,
  )

const cancelBody = async (response: Response) => {
  await response.body?.cancel().catch(() => undefined)
}

const tooLarge = () =>
  new Error("The camera still is too large.")

/** Read a body to its end, stopping as soon as it passes `maximumBytes`. */
const readBounded = async ({
  response,
  maximumBytes,
}: {
  response: Response
  maximumBytes: number
}) => {
  const declared = Number(
    response.headers.get("content-length") ?? 0,
  )
  if (declared > maximumBytes) {
    await cancelBody(response)
    throw tooLarge()
  }
  if (!response.body) {
    return new Uint8Array()
  }
  const reader = response.body.getReader()
  const readChunks = async (
    chunks: readonly Uint8Array[],
    total: number,
  ): Promise<{
    chunks: readonly Uint8Array[]
    total: number
  }> => {
    const { done: isDone, value } = await reader.read()
    if (isDone) {
      return { chunks, total }
    }
    const nextTotal = total + value.byteLength
    if (nextTotal > maximumBytes) {
      await reader.cancel().catch(() => undefined)
      throw tooLarge()
    }
    return readChunks(chunks.concat([value]), nextTotal)
  }
  const { chunks, total } = await readChunks([], 0)
  const body = new Uint8Array(total)
  chunks.reduce((offset, chunk) => {
    body.set(chunk, offset)
    return offset + chunk.byteLength
  }, 0)
  return body
}

/**
 * The whole body of one still. A failure or a response that is not a
 * supported picture keeps its status and type, with no body, so the media
 * route answers it as before (502 or 415). A stream (an MJPEG
 * `multipart/x-mixed-replace` body) never ends, so it is cancelled unread.
 */
const readStill = async ({
  response,
  maximumBytes,
}: {
  response: Response
  maximumBytes: number
}) => {
  const contentType =
    response.headers.get("content-type") ?? ""
  if (!response.ok || !isStillContentType(contentType)) {
    await cancelBody(response)
    return {
      status: response.status,
      contentType,
      body: new Uint8Array(),
      isKept: false,
    }
  }
  const body = await readBounded({ response, maximumBytes })
  return {
    status: response.status,
    contentType,
    body,
    isKept: body.byteLength > 0,
  }
}

/** Reject when `signal` aborts; `release` removes the listener. */
const watchAbandonment = (
  signal: AbortSignal | undefined,
) => {
  const watch = {
    release: () => {},
  }
  const abandoned = new Promise<never>(
    (_resolve, reject) => {
      if (!signal) {
        return
      }
      const abandon = () => {
        reject(
          signal.reason instanceof Error
            ? signal.reason
            : new Error("The request was abandoned."),
        )
      }
      signal.addEventListener("abort", abandon, {
        once: true,
      })
      watch.release = () => {
        signal.removeEventListener("abort", abandon)
      }
    },
  )
  return { abandoned, release: () => watch.release() }
}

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
  maximumEntries = MAXIMUM_ENTRIES,
  now = Date.now,
}: {
  windowMilliseconds?: number
  maximumBytes?: number
  maximumEntries?: number
  now?: () => number
} = {}) => {
  const entries = new Map<string, Entry>()
  const forget = (key: string, entry: Entry) => {
    if (entries.get(key) === entry) {
      entries.delete(key)
    }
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
    // A full table still answers the request; it only stops sharing it.
    const isShared =
      entries.has(key) || entries.size < maximumEntries
    if (isShared) {
      entries.set(key, entry)
    }
    entry.still.then(
      (still) => {
        entry.isSettled = true
        const remaining =
          windowMilliseconds - (now() - entry.startedAt)
        if (!isShared || !still.isKept || remaining <= 0) {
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
      if (signal?.aborted) {
        throw signal.reason instanceof Error
          ? signal.reason
          : new Error("The request was abandoned.")
      }
      const held = entries.get(key)
      const entry =
        held &&
        (!held.isSettled ||
          now() - held.startedAt < windowMilliseconds)
          ? held
          : start({ key, fetchStill })
      const abandonment = watchAbandonment(signal)
      try {
        const still = await Promise.race([
          entry.still,
          abandonment.abandoned,
        ])
        return new Response(
          still.body.byteLength > 0 ? still.body : null,
          {
            status: still.status,
            headers: still.contentType
              ? { "content-type": still.contentType }
              : {},
          },
        )
      } finally {
        abandonment.release()
      }
    },
    /** Stills held or in flight now, for tests. */
    size: () => entries.size,
  }
}

/** The shared still reader `attachPlatformRoutes` uses for `kind=camera`. */
export type SharedCameraStills = ReturnType<
  typeof createSharedCameraStills
>
