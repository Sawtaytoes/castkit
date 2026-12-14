import { describe, expect, test, vi } from "vitest"
import { createSharedCameraStills } from "./sharedCameraStills.ts"

const jpeg = (marker: number) =>
  new Response(Uint8Array.of(0xff, 0xd8, marker), {
    headers: { "content-type": "image/jpeg" },
  })

const readBytes = async (response: Response) =>
  Array.from(new Uint8Array(await response.arrayBuffer()))

const createClock = () => {
  const clock = { now: 1_000_000 }
  return {
    clock,
    now: () => clock.now,
  }
}

describe("createSharedCameraStills", () => {
  test("one source request answers every page that asks while it is in flight", async () => {
    const { now } = createClock()
    const stills = createSharedCameraStills({ now })
    const pending = {
      finish: (_response: Response) => {},
    }
    const fetchStill = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          pending.finish = resolve
        }),
    )
    const readers = [1, 2, 3, 4, 5].map(() =>
      stills.read({ key: "door", fetchStill }),
    )
    pending.finish(jpeg(1))
    const responses = await Promise.all(readers)
    expect(fetchStill).toHaveBeenCalledOnce()
    const bodies = await Promise.all(
      responses.map(readBytes),
    )
    expect(bodies).toEqual([
      [0xff, 0xd8, 1],
      [0xff, 0xd8, 1],
      [0xff, 0xd8, 1],
      [0xff, 0xd8, 1],
      [0xff, 0xd8, 1],
    ])
    expect(
      responses.map((response) =>
        response.headers.get("content-type"),
      ),
    ).toEqual([
      "image/jpeg",
      "image/jpeg",
      "image/jpeg",
      "image/jpeg",
      "image/jpeg",
    ])
  })

  test("a still is reused inside the window and fetched again after it", async () => {
    const { clock, now } = createClock()
    const stills = createSharedCameraStills({
      now,
      windowMilliseconds: 900,
    })
    const fetchStill = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(jpeg(1))
      .mockResolvedValueOnce(jpeg(2))
    expect(
      await readBytes(
        await stills.read({ key: "door", fetchStill }),
      ),
    ).toEqual([0xff, 0xd8, 1])
    clock.now += 899
    expect(
      await readBytes(
        await stills.read({ key: "door", fetchStill }),
      ),
    ).toEqual([0xff, 0xd8, 1])
    expect(fetchStill).toHaveBeenCalledOnce()
    clock.now += 1
    expect(
      await readBytes(
        await stills.read({ key: "door", fetchStill }),
      ),
    ).toEqual([0xff, 0xd8, 2])
    expect(fetchStill).toHaveBeenCalledTimes(2)
  })

  test("different cameras never share a still", async () => {
    const { now } = createClock()
    const stills = createSharedCameraStills({ now })
    const frontDoor = vi.fn(async () => jpeg(1))
    const backYard = vi.fn(async () => jpeg(2))
    expect(
      await readBytes(
        await stills.read({
          key: "front-door",
          fetchStill: frontDoor,
        }),
      ),
    ).toEqual([0xff, 0xd8, 1])
    expect(
      await readBytes(
        await stills.read({
          key: "back-yard",
          fetchStill: backYard,
        }),
      ),
    ).toEqual([0xff, 0xd8, 2])
    expect(frontDoor).toHaveBeenCalledOnce()
    expect(backYard).toHaveBeenCalledOnce()
  })

  test("a failed request is shared with the pages waiting for it and never with the next page", async () => {
    const { now } = createClock()
    const stills = createSharedCameraStills({ now })
    const pending = {
      fail: (_error: Error) => {},
    }
    const fetchStill = vi
      .fn<() => Promise<Response>>()
      .mockImplementationOnce(
        () =>
          new Promise<Response>((_resolve, reject) => {
            pending.fail = reject
          }),
      )
      .mockResolvedValueOnce(
        new Response("Bad gateway", { status: 502 }),
      )
      .mockResolvedValueOnce(jpeg(3))
    const first = stills.read({ key: "door", fetchStill })
    const second = stills.read({ key: "door", fetchStill })
    pending.fail(new Error("offline"))
    await expect(first).rejects.toThrow("offline")
    await expect(second).rejects.toThrow("offline")
    expect(stills.size()).toBe(0)
    const unavailable = await stills.read({
      key: "door",
      fetchStill,
    })
    expect(unavailable.ok).toBe(false)
    expect(stills.size()).toBe(0)
    expect(
      await readBytes(
        await stills.read({ key: "door", fetchStill }),
      ),
    ).toEqual([0xff, 0xd8, 3])
    expect(fetchStill).toHaveBeenCalledTimes(3)
  })

  test("a response that is not one picture is cancelled, refused, and not kept", async () => {
    const { now } = createClock()
    const stills = createSharedCameraStills({ now })
    const cancel = vi.fn()
    const endless = new ReadableStream<Uint8Array>({
      pull: (controller) => {
        controller.enqueue(Uint8Array.of(1))
      },
      cancel,
    })
    const response = await stills.read({
      key: "door",
      fetchStill: async () =>
        new Response(endless, {
          headers: {
            "content-type":
              "multipart/x-mixed-replace; boundary=frame",
          },
        }),
    })
    // The media route refuses a non-still `kind=camera` type with 415.
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe(
      "multipart/x-mixed-replace; boundary=frame",
    )
    expect(await readBytes(response)).toEqual([])
    expect(cancel).toHaveBeenCalledOnce()
    expect(stills.size()).toBe(0)
  })

  test("a picture type the media route does not serve is not kept", async () => {
    const { now } = createClock()
    const stills = createSharedCameraStills({ now })
    const fetchStill = vi.fn(
      async () =>
        new Response(Uint8Array.of(1, 2), {
          headers: { "content-type": "image/bmp" },
        }),
    )
    const response = await stills.read({
      key: "door",
      fetchStill,
    })
    expect(response.headers.get("content-type")).toBe(
      "image/bmp",
    )
    expect(await readBytes(response)).toEqual([])
    expect(stills.size()).toBe(0)
  })

  test("a still with no declared length stops reading as soon as it passes the limit", async () => {
    const { now } = createClock()
    const stills = createSharedCameraStills({
      now,
      maximumBytes: 4,
    })
    const pulls = { count: 0 }
    const cancel = vi.fn()
    const endless = new ReadableStream<Uint8Array>({
      pull: (controller) => {
        pulls.count += 1
        controller.enqueue(Uint8Array.of(0xff, 0xd8, 0xff))
      },
      cancel,
    })
    await expect(
      stills.read({
        key: "door",
        fetchStill: async () =>
          new Response(endless, {
            headers: { "content-type": "image/jpeg" },
          }),
      }),
    ).rejects.toThrow("The camera still is too large.")
    expect(cancel).toHaveBeenCalledOnce()
    expect(pulls.count).toBeLessThan(5)
    expect(stills.size()).toBe(0)
  })

  test("a page that already left asks the source for nothing", async () => {
    const { now } = createClock()
    const stills = createSharedCameraStills({ now })
    const fetchStill = vi.fn(async () => jpeg(1))
    const leaving = new AbortController()
    leaving.abort()
    await expect(
      stills.read({
        key: "door",
        fetchStill,
        signal: leaving.signal,
      }),
    ).rejects.toThrow()
    expect(fetchStill).not.toHaveBeenCalled()
  })

  test("a full table still answers a new camera without keeping it", async () => {
    const { now } = createClock()
    const stills = createSharedCameraStills({
      now,
      maximumEntries: 1,
    })
    const frontDoor = vi.fn(async () => jpeg(1))
    const backYard = vi.fn(async () => jpeg(2))
    await stills.read({
      key: "front-door",
      fetchStill: frontDoor,
    })
    expect(
      await readBytes(
        await stills.read({
          key: "back-yard",
          fetchStill: backYard,
        }),
      ),
    ).toEqual([0xff, 0xd8, 2])
    await stills.read({
      key: "back-yard",
      fetchStill: backYard,
    })
    expect(backYard).toHaveBeenCalledTimes(2)
    expect(stills.size()).toBe(1)
  })

  test("a still larger than the limit is refused", async () => {
    const { now } = createClock()
    const stills = createSharedCameraStills({
      now,
      maximumBytes: 2,
    })
    await expect(
      stills.read({
        key: "door",
        fetchStill: async () => jpeg(1),
      }),
    ).rejects.toThrow("The camera still is too large.")
    expect(stills.size()).toBe(0)
  })

  test("a page that leaves stops waiting without cancelling the shared request", async () => {
    const { now } = createClock()
    const stills = createSharedCameraStills({ now })
    const pending = {
      finish: (_response: Response) => {},
    }
    const fetchStill = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          pending.finish = resolve
        }),
    )
    const leaving = new AbortController()
    const leaver = stills.read({
      key: "door",
      fetchStill,
      signal: leaving.signal,
    })
    const stayer = stills.read({ key: "door", fetchStill })
    leaving.abort()
    await expect(leaver).rejects.toThrow()
    pending.finish(jpeg(4))
    expect(await readBytes(await stayer)).toEqual([
      0xff, 0xd8, 4,
    ])
    expect(fetchStill).toHaveBeenCalledOnce()
  })

  test("a held still is released after its window", async () => {
    vi.useFakeTimers()
    try {
      const stills = createSharedCameraStills({
        windowMilliseconds: 900,
      })
      await stills.read({
        key: "door",
        fetchStill: async () => jpeg(1),
      })
      expect(stills.size()).toBe(1)
      await vi.advanceTimersByTimeAsync(900)
      expect(stills.size()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})
