import { afterEach, expect, test, vi } from "vitest"
import {
  getRefusingPort,
  startMinimalBroker,
} from "../__tests__/setup/minimalBroker.ts"
import {
  createMqttPublisher,
  type MqttPublisher,
} from "./publisher.ts"

/**
 * The real mqtt.js client against a real socket: first a port that refuses
 * every connection, then a broker that starts listening on it. The unit tests
 * fake the client; this proves mqtt.js itself retries, emits the events the
 * publisher listens for, and accepts the growing retry delay.
 */

const availabilityTopic = "castkit/bridge/availability"

const cleanups: (() => Promise<void>)[] = []

// In reverse order, so the publisher closes before its broker does.
afterEach(async () => {
  await cleanups
    .splice(0)
    .reverse()
    .reduce(
      (previous, cleanup) => previous.then(cleanup),
      Promise.resolve(),
    )
  vi.restoreAllMocks()
})

const buildPublisher = async (port: number) => {
  const publisher = await createMqttPublisher({
    config: {
      url: `mqtt://127.0.0.1:${port}`,
      username: "",
      password: "",
      caFile: undefined,
      isRejectUnauthorized: true,
    },
    availabilityTopic,
  })
  cleanups.push(() => publisher.close())
  return publisher
}

const waitFor = async (
  isDone: () => boolean,
  timeoutMilliseconds = 8_000,
) => {
  const startedAt = Date.now()
  while (!isDone()) {
    if (Date.now() - startedAt > timeoutMilliseconds) {
      throw new Error("timed out waiting")
    }
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
}

const getErrorLines = (consoleError: {
  mock: { calls: unknown[][] }
}) => consoleError.mock.calls.map((call) => String(call[0]))

test("a refused broker does not stop startup, and the publisher connects and subscribes once the broker starts", {
  timeout: 15_000,
}, async () => {
  const consoleError = vi
    .spyOn(console, "error")
    .mockImplementation(() => {})
  vi.spyOn(console, "log").mockImplementation(() => {})
  const port = await getRefusingPort()

  const publisher: MqttPublisher =
    await buildPublisher(port)
  expect(publisher.isConnected).toBe(false)

  await waitFor(() =>
    getErrorLines(consoleError).some((line) =>
      line.includes("ECONNREFUSED"),
    ),
  )

  // While the broker is down, startup work neither waits nor fails.
  await publisher.subscribe({
    topics: ["points/state/+", "ai-usage/state"],
    handler: () => {},
  })
  await publisher.publish({
    topic: "castkit/early/state",
    payload: "built from defaults",
    isRetained: true,
  })

  const broker = await startMinimalBroker({ port })
  cleanups.push(() => broker.close())

  await publisher.whenConnected()
  expect(publisher.isConnected).toBe(true)
  await waitFor(
    () =>
      broker.subscribedTopics.length === 2 &&
      broker.publishes.some(
        (message) => message.topic === availabilityTopic,
      ),
  )

  expect(broker.subscribedTopics).toEqual([
    "points/state/+",
    "ai-usage/state",
  ])
  expect(broker.publishes).toEqual([
    {
      topic: availabilityTopic,
      payload: "online",
      isRetained: true,
    },
  ])

  await publisher.publish({
    topic: "castkit/a/state",
    payload: "live",
    isRetained: true,
  })
  expect(broker.publishes.at(-1)).toEqual({
    topic: "castkit/a/state",
    payload: "live",
    isRetained: true,
  })
})

test("closing while the broker is still down returns promptly", {
  timeout: 10_000,
}, async () => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  vi.spyOn(console, "log").mockImplementation(() => {})
  const port = await getRefusingPort()
  const publisher = await createMqttPublisher({
    config: {
      url: `mqtt://127.0.0.1:${port}`,
      username: "",
      password: "",
      caFile: undefined,
      isRejectUnauthorized: true,
    },
    availabilityTopic,
  })
  const startedAt = Date.now()
  await publisher.close()
  expect(Date.now() - startedAt).toBeLessThan(2_000)
})
