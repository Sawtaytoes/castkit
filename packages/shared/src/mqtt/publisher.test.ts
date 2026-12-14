import { EventEmitter } from "node:events"
import {
  afterEach,
  beforeEach,
  expect,
  test,
  vi,
} from "vitest"

/**
 * A stand-in for the mqtt.js client that is a real EventEmitter, so
 * `listenerCount` means what it means in production. That count is the whole
 * point of these tests.
 */
class FakeClient extends EventEmitter {
  // mqtt.js names this flag; the fake has to match it.
  // eslint-disable-next-line @typescript-eslint/naming-convention
  connected = false
  options: { reconnectPeriod?: number } = {}
  publishAsync = vi.fn(async () => {})
  subscribeAsync = vi.fn(
    async (_subscriptions: object) => {},
  )
  endAsync = vi.fn(async (_isForced?: boolean) => {})
}

const fakeClient = new FakeClient()

const connect = vi.fn(
  (_url: string, options: { reconnectPeriod?: number }) => {
    fakeClient.options = { ...options }
    return fakeClient
  },
)

vi.mock("mqtt", () => ({
  default: {
    connect: (...args: unknown[]) =>
      connect(...(args as [string, object])),
  },
}))

const { createMqttPublisher, getRetryDelay } = await import(
  "./publisher.ts"
)

/** A publisher whose broker has not answered yet. */
const buildUnconnectedPublisher = () =>
  createMqttPublisher({
    config: {
      url: "mqtt://broker.example:1883",
      username: "",
      password: "",
      caFile: undefined,
      isRejectUnauthorized: true,
    },
    availabilityTopic: "castkit/bridge/availability",
  })

/** What mqtt.js does when the broker answers. */
const connectBroker = () => {
  fakeClient.connected = true
  fakeClient.emit("connect")
}

/** A publisher whose broker has answered. */
const buildPublisher = async () => {
  const publisher = await buildUnconnectedPublisher()
  connectBroker()
  return publisher
}

beforeEach(() => {
  fakeClient.removeAllListeners()
  fakeClient.connected = false
  fakeClient.publishAsync.mockClear()
  fakeClient.endAsync.mockClear()
  fakeClient.subscribeAsync.mockReset()
  fakeClient.subscribeAsync.mockImplementation(
    async () => {},
  )
  connect.mockClear()
  vi.spyOn(console, "log").mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

test("many subscribers share one message listener", async () => {
  const publisher = await buildPublisher()
  await Promise.all(
    Array.from({ length: 12 }, (_unused, index) =>
      publisher.subscribe({
        topics: [`castkit/source-${index}/#`],
        handler: () => {},
      }),
    ),
  )
  /*
   * One, not twelve. mqtt.js inherits Node's default limit of ten, so a
   * listener per subscriber made the sixth source log a
   * MaxListenersExceededWarning on every boot — and the growth was unbounded.
   */
  expect(fakeClient.listenerCount("message")).toBe(1)
  expect(fakeClient.subscribeAsync).toHaveBeenCalledTimes(
    12,
  )
  await publisher.close()
})

test("every handler still receives every message", async () => {
  // Each subscriber already filtered by topic itself, so one shared listener
  // has to deliver to all of them or the fan-out changes behavior.
  const publisher = await buildPublisher()
  const first = vi.fn()
  const second = vi.fn()
  await publisher.subscribe({
    topics: ["castkit/a/#"],
    handler: first,
  })
  await publisher.subscribe({
    topics: ["castkit/b/#"],
    handler: second,
  })
  fakeClient.emit(
    "message",
    "castkit/a/state",
    Buffer.from("payload"),
  )
  const delivered = {
    topic: "castkit/a/state",
    payload: "payload",
  }
  expect(first).toHaveBeenCalledWith(delivered)
  expect(second).toHaveBeenCalledWith(delivered)
  await publisher.close()
})

test("the same handler registered twice runs once", async () => {
  const publisher = await buildPublisher()
  const handler = vi.fn()
  await publisher.subscribe({
    topics: ["castkit/a/#"],
    handler,
  })
  await publisher.subscribe({
    topics: ["castkit/b/#"],
    handler,
  })
  fakeClient.emit(
    "message",
    "castkit/a/state",
    Buffer.from("payload"),
  )
  expect(handler).toHaveBeenCalledTimes(1)
  await publisher.close()
})

test("a publisher with no broker URL subscribes to nothing", async () => {
  const publisher = await createMqttPublisher({
    config: {
      url: "",
      username: "",
      password: "",
      caFile: undefined,
      isRejectUnauthorized: true,
    },
    availabilityTopic: "castkit/bridge/availability",
  })
  expect(publisher.isEnabled).toBe(false)
  await publisher.subscribe({
    topics: ["castkit/a/#"],
    handler: () => {},
  })
  expect(fakeClient.subscribeAsync).not.toHaveBeenCalled()
})

test("a repeat subscription is sent again so the broker re-sends retained values", async () => {
  const publisher = await buildPublisher()
  await publisher.subscribe({
    topics: ["points/state/+", "points/resp/scan"],
    handler: () => {},
  })
  expect(fakeClient.subscribeAsync).toHaveBeenCalledWith({
    "points/state/+": { qos: 1 },
    "points/resp/scan": { qos: 1 },
    resubscribe: true,
  })
  await publisher.close()
})

/** The topics of each SUBSCRIBE sent since the last `mockClear`, one array per packet. */
const getSubscribedPackets = () =>
  fakeClient.subscribeAsync.mock.calls.map((call) =>
    Object.keys(call[0]).filter(
      (key) => key !== "resubscribe",
    ),
  )

/** Lets the reconnect handler's subscriptions settle. */
const flushReconnect = () =>
  new Promise((resolve) => setImmediate(resolve))

test("mqtt.js's own resubscribe is off, because this wrapper owns it", async () => {
  const publisher = await buildPublisher()
  expect(connect).toHaveBeenCalledWith(
    "mqtt://broker.example:1883",
    expect.objectContaining({ resubscribe: false }),
  )
  await publisher.close()
})

test("a reconnect resubscribes every topic, each in its own packet", async () => {
  const publisher = await buildPublisher()
  await publisher.subscribe({
    topics: ["points/state/+", "points/resp/scan"],
    handler: () => {},
  })
  await publisher.subscribe({
    topics: ["ai-usage/state"],
    handler: () => {},
  })
  fakeClient.subscribeAsync.mockClear()
  fakeClient.emit("connect")
  await flushReconnect()
  /*
   * One packet per topic: a broker that refuses one topic in a packet makes
   * mqtt.js forget every topic in it, so a shared packet would let one
   * refusal take the rest down with it.
   */
  expect(getSubscribedPackets()).toEqual([
    ["points/state/+"],
    ["points/resp/scan"],
    ["ai-usage/state"],
  ])
  await publisher.close()
})

test("a refused topic on reconnect costs only that topic and is retried next time", async () => {
  const publisher = await buildPublisher()
  const consoleError = vi
    .spyOn(console, "error")
    .mockImplementation(() => {})
  await publisher.subscribe({
    topics: ["points/ledger", "ai-usage/state"],
    handler: () => {},
  })
  fakeClient.subscribeAsync.mockImplementation(
    async (subscriptions) => {
      if (Object.hasOwn(subscriptions, "points/ledger")) {
        throw new Error(
          "Subscribe error: Unspecified error",
        )
      }
    },
  )
  fakeClient.subscribeAsync.mockClear()
  fakeClient.emit("connect")
  await flushReconnect()
  expect(getSubscribedPackets()).toEqual([
    ["points/ledger"],
    ["ai-usage/state"],
  ])
  expect(consoleError).toHaveBeenCalledWith(
    "[mqtt] resubscribing to points/ledger failed",
    expect.any(Error),
  )
  fakeClient.subscribeAsync.mockClear()
  fakeClient.emit("connect")
  await flushReconnect()
  expect(getSubscribedPackets()).toEqual([
    ["points/ledger"],
    ["ai-usage/state"],
  ])
  await publisher.close()
})

test("a topic refused at first subscription is still retried after a reconnect", async () => {
  const publisher = await buildPublisher()
  fakeClient.subscribeAsync.mockRejectedValueOnce(
    new Error("Subscribe error: Unspecified error"),
  )
  await expect(
    publisher.subscribe({
      topics: ["points/ledger"],
      handler: () => {},
    }),
  ).rejects.toThrow("Subscribe error")
  fakeClient.subscribeAsync.mockClear()
  fakeClient.emit("connect")
  await flushReconnect()
  expect(getSubscribedPackets()).toEqual([
    ["points/ledger"],
  ])
  await publisher.close()
})

test("a handler that rejects is logged and the other handlers still run", async () => {
  const publisher = await buildPublisher()
  const consoleError = vi
    .spyOn(console, "error")
    .mockImplementation(() => {})
  const failure = new Error("render failed")
  const failing = vi.fn(async () => {
    throw failure
  })
  const healthy = vi.fn()
  await publisher.subscribe({
    topics: ["castkit/a/#"],
    handler: failing,
  })
  await publisher.subscribe({
    topics: ["castkit/a/#"],
    handler: healthy,
  })
  fakeClient.emit(
    "message",
    "castkit/a/view/set",
    Buffer.from("Clock"),
  )
  await flushReconnect()
  expect(healthy).toHaveBeenCalledTimes(1)
  expect(consoleError).toHaveBeenCalledWith(
    "[mqtt] handler for castkit/a/view/set failed",
    failure,
  )
  await publisher.close()
})

test("a handler that throws synchronously cannot break the message listener", async () => {
  const publisher = await buildPublisher()
  const consoleError = vi
    .spyOn(console, "error")
    .mockImplementation(() => {})
  const failure = new Error("bad payload")
  const healthy = vi.fn()
  await publisher.subscribe({
    topics: ["castkit/a/#"],
    handler: () => {
      throw failure
    },
  })
  await publisher.subscribe({
    topics: ["castkit/a/#"],
    handler: healthy,
  })
  expect(() =>
    fakeClient.emit(
      "message",
      "castkit/a/view/set",
      Buffer.from("Clock"),
    ),
  ).not.toThrow()
  // The handlers start synchronously, so the next one has already run.
  expect(healthy).toHaveBeenCalledTimes(1)
  await flushReconnect()
  expect(consoleError).toHaveBeenCalledWith(
    "[mqtt] handler for castkit/a/view/set failed",
    failure,
  )
  await publisher.close()
})

/*
 * A broker that is down at startup. The server used to await the first
 * connection and exit when it was refused, so every panel got a 502 until the
 * broker came back.
 */

test("the publisher is ready before the broker answers", async () => {
  const publisher = await buildUnconnectedPublisher()
  expect(publisher.isEnabled).toBe(true)
  expect(publisher.isConnected).toBe(false)
  await publisher.close()
})

test("a refused connection is logged, not thrown", async () => {
  const publisher = await buildUnconnectedPublisher()
  const consoleError = vi
    .spyOn(console, "error")
    .mockImplementation(() => {})
  /*
   * An EventEmitter throws an `error` event that has no listener, and that
   * throw is what would take the process down.
   */
  expect(() =>
    fakeClient.emit(
      "error",
      new Error("connect ECONNREFUSED 10.0.0.1:8883"),
    ),
  ).not.toThrow()
  expect(consoleError).toHaveBeenCalledWith(
    "[mqtt] broker connection failed (connect ECONNREFUSED 10.0.0.1:8883); retrying in 1 s",
  )
  await publisher.close()
})

test("a publish before the first connection resolves and sends nothing", async () => {
  const publisher = await buildUnconnectedPublisher()
  vi.spyOn(console, "error").mockImplementation(() => {})
  await expect(
    publisher.publish({
      topic: "castkit/a/image",
      payload: "frame",
      isRetained: true,
    }),
  ).resolves.toBeUndefined()
  expect(fakeClient.publishAsync).not.toHaveBeenCalled()
  await publisher.close()
})

test("a subscription made before the first connection is sent when the broker answers", async () => {
  const publisher = await buildUnconnectedPublisher()
  const handler = vi.fn()
  await publisher.subscribe({
    topics: ["points/state/+", "ai-usage/state"],
    handler,
  })
  expect(fakeClient.subscribeAsync).not.toHaveBeenCalled()
  connectBroker()
  await flushReconnect()
  expect(getSubscribedPackets()).toEqual([
    ["points/state/+"],
    ["ai-usage/state"],
  ])
  fakeClient.emit(
    "message",
    "ai-usage/state",
    Buffer.from("42"),
  )
  expect(handler).toHaveBeenCalledWith({
    topic: "ai-usage/state",
    payload: "42",
  })
  await publisher.close()
})

test("the first connection publishes availability and settles whenConnected", async () => {
  const publisher = await buildUnconnectedPublisher()
  const onConnected = vi.fn()
  void publisher.whenConnected().then(onConnected)
  await flushReconnect()
  expect(onConnected).not.toHaveBeenCalled()
  connectBroker()
  await flushReconnect()
  expect(onConnected).toHaveBeenCalledTimes(1)
  expect(publisher.isConnected).toBe(true)
  expect(fakeClient.publishAsync).toHaveBeenCalledWith(
    "castkit/bridge/availability",
    "online",
    { retain: true, qos: 1 },
  )
  // Settled once: a later call resolves at once.
  await expect(
    publisher.whenConnected(),
  ).resolves.toBeUndefined()
  await publisher.close()
})

test("publishes after the first connection reach the client", async () => {
  const publisher = await buildPublisher()
  fakeClient.publishAsync.mockClear()
  await publisher.publish({
    topic: "castkit/a/image",
    payload: "frame",
    isRetained: true,
  })
  expect(fakeClient.publishAsync).toHaveBeenCalledWith(
    "castkit/a/image",
    "frame",
    { retain: true, qos: 1 },
  )
  await publisher.close()
})

test("each retry waits longer, up to a ceiling, and a connection resets the wait", async () => {
  const publisher = await buildUnconnectedPublisher()
  expect(fakeClient.options.reconnectPeriod).toBe(1_000)
  const periods = Array.from({ length: 7 }, () => {
    fakeClient.emit("reconnect")
    return fakeClient.options.reconnectPeriod
  })
  expect(periods).toEqual([
    2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000,
  ])
  connectBroker()
  expect(fakeClient.options.reconnectPeriod).toBe(1_000)
  fakeClient.emit("reconnect")
  expect(fakeClient.options.reconnectPeriod).toBe(2_000)
  await publisher.close()
})

test("the retry delay doubles from one second to thirty", () => {
  expect([0, 1, 2, 3, 4, 5, 10].map(getRetryDelay)).toEqual(
    [1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000],
  )
})

test("closing without a connection skips the offline publish and ends at once", async () => {
  const publisher = await buildUnconnectedPublisher()
  await publisher.close()
  expect(fakeClient.publishAsync).not.toHaveBeenCalled()
  expect(fakeClient.endAsync).toHaveBeenCalledWith(true)
})

test("closing with a connection publishes offline first", async () => {
  const publisher = await buildPublisher()
  fakeClient.publishAsync.mockClear()
  await publisher.close()
  expect(fakeClient.publishAsync).toHaveBeenCalledWith(
    "castkit/bridge/availability",
    "offline",
    { retain: true, qos: 1 },
  )
  expect(fakeClient.endAsync).toHaveBeenCalledWith()
})

test("the availability heartbeat waits while the broker is down", async () => {
  vi.useFakeTimers()
  try {
    const publisher = await buildUnconnectedPublisher()
    vi.advanceTimersByTime(60_000)
    expect(fakeClient.publishAsync).not.toHaveBeenCalled()
    connectBroker()
    fakeClient.publishAsync.mockClear()
    vi.advanceTimersByTime(60_000)
    expect(fakeClient.publishAsync).toHaveBeenCalledWith(
      "castkit/bridge/availability",
      "online",
      { retain: true, qos: 1 },
    )
    await publisher.close()
  } finally {
    vi.useRealTimers()
  }
})

test("closing gives up on the offline publish when the broker stops answering", async () => {
  vi.useFakeTimers()
  try {
    const publisher = await buildPublisher()
    fakeClient.publishAsync.mockImplementationOnce(
      () => new Promise(() => {}),
    )
    const closing = publisher.close()
    await vi.advanceTimersByTimeAsync(2_000)
    await closing
    expect(fakeClient.endAsync).toHaveBeenCalledWith(true)
  } finally {
    vi.useRealTimers()
  }
})

test("a refused connection with an empty message logs its code", async () => {
  const publisher = await buildUnconnectedPublisher()
  const consoleError = vi
    .spyOn(console, "error")
    .mockImplementation(() => {})
  // What Node raises for a host name with both IPv4 and IPv6 addresses.
  const error = Object.assign(new AggregateError([], ""), {
    code: "ECONNREFUSED",
  })
  fakeClient.emit("error", error)
  expect(consoleError).toHaveBeenCalledWith(
    "[mqtt] broker connection failed (ECONNREFUSED); retrying in 1 s",
  )
  await publisher.close()
})

/** Whether `promise` has settled, without waiting for it. */
const getIsSettled = async (promise: Promise<void>) => {
  const state = { isSettled: false }
  void promise.then(() => {
    state.isSettled = true
  })
  await vi.advanceTimersByTimeAsync(0)
  return state.isSettled
}

test("whenSettled waits for the connection to stay up for the whole window", async () => {
  vi.useFakeTimers()
  try {
    const publisher = await buildUnconnectedPublisher()
    const settled = publisher.whenSettled(5_000)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(await getIsSettled(settled)).toBe(false)

    connectBroker()
    await vi.advanceTimersByTimeAsync(4_000)
    expect(await getIsSettled(settled)).toBe(false)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(await getIsSettled(settled)).toBe(true)
    await publisher.close()
  } finally {
    vi.useRealTimers()
  }
})

test("whenSettled starts its window again after a drop inside it", async () => {
  vi.useFakeTimers()
  try {
    const publisher = await buildPublisher()
    const settled = publisher.whenSettled(5_000)
    await vi.advanceTimersByTimeAsync(3_000)
    // The broker drops before its retained values could all arrive.
    fakeClient.connected = false
    fakeClient.emit("close")
    await vi.advanceTimersByTimeAsync(4_000)
    expect(await getIsSettled(settled)).toBe(false)

    connectBroker()
    await vi.advanceTimersByTimeAsync(4_000)
    expect(await getIsSettled(settled)).toBe(false)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(await getIsSettled(settled)).toBe(true)
    await publisher.close()
  } finally {
    vi.useRealTimers()
  }
})

test("whenSettled stops waiting and never resolves after close", async () => {
  vi.useFakeTimers()
  try {
    const publisher = await buildPublisher()
    const settled = publisher.whenSettled(5_000)
    await vi.advanceTimersByTimeAsync(1_000)
    fakeClient.connected = false
    await publisher.close()
    await vi.advanceTimersByTimeAsync(5_000)
    expect(vi.getTimerCount()).toBe(0)
    expect(await getIsSettled(settled)).toBe(false)
  } finally {
    vi.useRealTimers()
  }
})
