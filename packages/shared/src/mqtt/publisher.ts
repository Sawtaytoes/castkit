import { readFileSync } from "node:fs"
import mqtt, { type ISubscriptionMap } from "mqtt"

/**
 * Thin MQTT client wrapper for the CastKit bridge. Connects with a Last-Will on
 * the bridge availability topic (so HA marks everything offline if the server
 * dies), publishes discovery/image/state, and dispatches command messages back
 * to a handler.
 *
 * If no broker URL is configured it returns a no-op publisher, so the server
 * still boots and serves HTTP without MQTT (dev / no-HA mode).
 *
 * An unreachable broker does not stop the server either. The publisher returns
 * at once and connects in the background, retrying with a growing delay, so
 * the HTTP server and the browser panels never wait for the broker. A broker
 * outage at startup once made the server exit, restart, and answer every panel
 * with a 502 until the broker returned. Supports both
 * plaintext (`mqtt://…:1883`) and TLS (`mqtts://…:8883`, optional CA +
 * `rejectUnauthorized`) — no client cert, matching the broker's setup.
 */

/** Broker-connection subset of the server's MQTT config. */
export type MqttConnectionConfig = {
  url: string
  username: string
  password: string
  caFile: string | undefined
  isRejectUnauthorized: boolean
}

export type CommandHandler = (params: {
  topic: string
  payload: string
}) => void | Promise<void>

export type MqttPublisher = {
  isEnabled: boolean
  /** Whether the broker connection is up right now. */
  readonly isConnected: boolean
  /**
   * Resolves at the first broker connection, and at once after that. Work that
   * must reach the broker, such as discovery and the retained-default seeds,
   * waits for this. It also resolves at once when MQTT is disabled.
   */
  whenConnected: () => Promise<void>
  /**
   * Resolves once the connection has stayed up, without a break, for
   * `settleMilliseconds` counted from this call. That is the window the
   * broker gets to replay retained values, so work that seeds defaults for
   * missing values waits for this. A drop restarts the count at the next
   * connection. It resolves at once when MQTT is disabled.
   */
  whenSettled: (settleMilliseconds: number) => Promise<void>
  publish: (params: {
    topic: string
    payload: string | Uint8Array
    isRetained?: boolean
  }) => Promise<void>
  subscribe: (params: {
    topics: string[]
    handler: CommandHandler
  }) => Promise<void>
  close: () => Promise<void>
}

/*
 * Runs one handler so that every failure becomes a rejection the caller can
 * log. The handler still starts synchronously, but a synchronous throw lands
 * in the returned promise instead of escaping into mqtt.js's packet handling,
 * and an async rejection no longer goes unhandled. One failed render, push, or
 * Immich call must cost only that message, never the whole server.
 */
const runHandler = async ({
  handler,
  topic,
  payload,
}: {
  handler: CommandHandler
  topic: string
  payload: string
}) => {
  await handler({ topic, payload })
}

/*
 * A refused connection to a host name with both IPv4 and IPv6 addresses is an
 * `AggregateError` whose message is empty; its `code` still names the cause.
 */
const describeError = (
  error: Error & { code?: string | number },
) =>
  error.message ||
  (error.code === undefined
    ? error.name
    : String(error.code))

/** The delay before the first retry of a refused or dropped connection. */
const FIRST_RETRY_MILLISECONDS = 1_000

/** The longest delay between retries while the broker stays down. */
const LONGEST_RETRY_MILLISECONDS = 30_000

/** How long `close` waits for the broker to take the "offline" message. */
const CLOSE_WAIT_MILLISECONDS = 2_000

/** Doubles from one second to a 30-second ceiling. */
export const getRetryDelay = (attemptCount: number) =>
  Math.min(
    LONGEST_RETRY_MILLISECONDS,
    FIRST_RETRY_MILLISECONDS * 2 ** attemptCount,
  )

const createNoopPublisher = (): MqttPublisher => ({
  isEnabled: false,
  isConnected: false,
  whenConnected: async () => {},
  whenSettled: async () => {},
  publish: async () => {},
  subscribe: async () => {},
  close: async () => {},
})

export const createMqttPublisher = async ({
  config,
  availabilityTopic,
}: {
  config: MqttConnectionConfig
  availabilityTopic: string
}): Promise<MqttPublisher> => {
  if (!config.url) {
    console.log("[mqtt] no MQTT_URL set — MQTT disabled")
    return createNoopPublisher()
  }

  /*
   * `connect`, not `connectAsync`: the async form rejects on the first refused
   * connection, and the server used to exit on that rejection. This form
   * returns at once and keeps retrying; `reconnectPeriod` is the first retry
   * delay, and the `reconnect` listener below grows it.
   */
  const client = mqtt.connect(config.url, {
    username: config.username || undefined,
    password: config.password || undefined,
    ca: config.caFile
      ? [readFileSync(config.caFile)]
      : undefined,
    rejectUnauthorized: config.isRejectUnauthorized,
    reconnectPeriod: FIRST_RETRY_MILLISECONDS,
    /*
     * This wrapper resubscribes after a reconnect itself; see
     * `resubscribeAll` below for why mqtt.js must not.
     */
    resubscribe: false,
    will: {
      topic: availabilityTopic,
      payload: Buffer.from("offline"),
      retain: true,
      qos: 1,
    },
  })

  /*
   * Without an `error` listener, Node throws the event and the process exits,
   * which is the outage this wrapper exists to survive. A refused or dropped
   * connection is logged with the delay before the next attempt.
   */
  client.on("error", (error) => {
    console.error(
      `[mqtt] broker connection failed (${describeError(error)}); retrying in ${Math.round(client.options.reconnectPeriod ?? FIRST_RETRY_MILLISECONDS) / 1000} s`,
    )
  })

  /*
   * mqtt.js retries on a fixed period. It reads `options.reconnectPeriod` each
   * time it schedules the next attempt, and it emits `reconnect` just before
   * an attempt, so doubling the period here spaces out the attempt after that
   * one. A successful connection resets it.
   */
  const retryState = { attemptCount: 0 }
  client.on("reconnect", () => {
    retryState.attemptCount += 1
    client.options.reconnectPeriod = getRetryDelay(
      retryState.attemptCount,
    )
  })

  client.on("offline", () => {
    console.error(
      `[mqtt] broker ${config.url} is unreachable; the server keeps serving and retries in the background`,
    )
  })

  const publishOnline = () =>
    client.publishAsync(availabilityTopic, "online", {
      retain: true,
      qos: 1,
    })

  // Availability heartbeat: another instance shutting down (or a stale LWT)
  // can overwrite the retained availability with "offline" even though this
  // server is alive and pushing — HA then ignores every push. Republishing
  // "online" each minute heals that within one interval. Skipped while the
  // broker is down: the connect listener publishes it again on return.
  const heartbeatInterval = setInterval(() => {
    if (!client.connected) {
      return
    }
    publishOnline().catch((error) => {
      console.error(
        "[mqtt] availability heartbeat failed",
        error,
      )
    })
  }, 60_000)

  /*
   * Every topic this client has asked for, so a reconnect can ask again.
   *
   * mqtt.js keeps its own list for this, and loses all of it at once: it
   * resends the whole list as ONE SUBSCRIBE packet, and when the broker
   * refuses any single topic in that packet's SUBACK, mqtt.js deletes every
   * topic the packet carried. The connection that was open keeps the topics
   * the broker did grant, so nothing looks wrong — until the next reconnect,
   * which then resubscribes to nothing. Every MQTT channel goes stale while
   * the client stays connected and keeps publishing its heartbeat. That
   * happened when a broker ACL change refused one topic for a single restart.
   *
   * So the list lives here, each topic is resent in its own packet, and a
   * refused topic stays on the list: one refusal costs only that topic, and
   * the next reconnect tries it again in case the broker now allows it.
   */
  const subscribedTopics = new Set<string>()

  const subscribeTopics = (topics: string[]) =>
    // mqtt.js types the flag as an intersection its own index signature
    // contradicts, so no object literal satisfies it without a cast.
    client.subscribeAsync({
      ...Object.fromEntries(
        topics.map((topic) => [topic, { qos: 1 }]),
      ),
      resubscribe: true,
    } as ISubscriptionMap)

  const resubscribeAll = () =>
    Promise.all(
      Array.from(subscribedTopics).map((topic) =>
        subscribeTopics([topic]).catch((error: unknown) => {
          console.error(
            `[mqtt] resubscribing to ${topic} failed`,
            error,
          )
        }),
      ),
    )

  /*
   * Resolved at the first connection. Until then nothing has been read back
   * from the broker's retained topics, so anything published would be built
   * from defaults; `publish` drops it instead, and the server publishes its
   * real state once this resolves.
   */
  const firstConnection = Promise.withResolvers<void>()
  const connectionState = {
    hasConnected: false,
    droppedPublishCount: 0,
    connectedAt: 0,
    isClosed: false,
  }

  // Runs on the first connection and on every reconnect: re-assert
  // availability and every subscription, including the ones made while the
  // broker was still unreachable.
  client.on("connect", () => {
    retryState.attemptCount = 0
    client.options.reconnectPeriod =
      FIRST_RETRY_MILLISECONDS
    if (connectionState.hasConnected) {
      console.log(`[mqtt] reconnected to ${config.url}`)
    } else {
      console.log(
        connectionState.droppedPublishCount > 0
          ? `[mqtt] connected to ${config.url}; dropped ${connectionState.droppedPublishCount} publishes made before the first connection`
          : `[mqtt] connected to ${config.url}`,
      )
    }
    connectionState.hasConnected = true
    connectionState.connectedAt = Date.now()
    publishOnline().catch((error: unknown) => {
      console.error(
        "[mqtt] publishing availability failed",
        error,
      )
    })
    void resubscribeAll()
    firstConnection.resolve()
  })

  /*
   * ONE `message` listener on the client, fanning out to the handlers.
   *
   * `subscribe` used to add a listener of its own per call. Every subscriber
   * already received every message and filtered by topic itself, so the extra
   * listeners bought nothing — and mqtt.js inherits Node's default limit of
   * ten, so the sixth source made the server log a
   * `MaxListenersExceededWarning` on every boot. Raising the limit would have
   * moved the number without removing the growth.
   *
   * A Set, not an array: registering the same handler twice is a mistake, not
   * a request to run it twice.
   */
  const messageHandlers = new Set<CommandHandler>()
  client.on("message", (topic, payloadBuffer) => {
    const payload = payloadBuffer.toString()
    messageHandlers.forEach((handler) => {
      runHandler({ handler, topic, payload }).catch(
        (error: unknown) => {
          console.error(
            `[mqtt] handler for ${topic} failed`,
            error,
          )
        },
      )
    })
  })

  return {
    isEnabled: true,
    get isConnected() {
      return client.connected
    },
    whenConnected: () => firstConnection.promise,
    whenSettled: async (settleMilliseconds) => {
      const calledAt = Date.now()
      await firstConnection.promise
      // Re-checked after each wait: the connection must have been up for the
      // whole window, so a drop and reconnect inside it starts the count again.
      const getRemainingMilliseconds = () =>
        client.connected
          ? settleMilliseconds -
            (Date.now() -
              Math.max(
                calledAt,
                connectionState.connectedAt,
              ))
          : settleMilliseconds
      while (getRemainingMilliseconds() > 0) {
        await new Promise((resolve) => {
          setTimeout(
            resolve,
            getRemainingMilliseconds(),
          ).unref()
        })
        // After `close`, stop waiting and never resolve, so nothing seeds
        // defaults into a publisher that has shut down.
        if (connectionState.isClosed) {
          await new Promise(() => {})
        }
      }
    },
    /*
     * Before the first connection a publish is dropped and resolves, so a
     * caller never waits on, or fails because of, a broker that has not
     * answered yet. After that, mqtt.js holds a publish made during a
     * reconnect and sends it when the connection returns, as it always has.
     */
    publish: async ({
      topic,
      payload,
      isRetained = false,
    }) => {
      if (!connectionState.hasConnected) {
        if (connectionState.droppedPublishCount === 0) {
          console.log(
            `[mqtt] not connected yet; dropping publishes until the broker answers (first: ${topic})`,
          )
        }
        connectionState.droppedPublishCount += 1
        return
      }
      await client.publishAsync(topic, payload as never, {
        retain: isRetained,
        qos: 1,
      })
    },
    /*
     * ⚠️ A repeat subscription must reach the broker. The broker sends a
     * topic's retained message only in answer to a SUBSCRIBE, and a source
     * that restarts — which every channel edit does — subscribes again to get
     * back the retained value it lost with its old instance. A producer that
     * publishes only on change (a points service between scans) otherwise
     * leaves the channel waiting for hours. mqtt.js drops a SUBSCRIBE for a
     * topic on its own resubscribe list; that list stays empty while its
     * `resubscribe` option is off, and `subscribeTopics` also sends
     * `resubscribe: true`, so turning the option back on cannot bring the
     * drop back.
     */
    subscribe: async ({ topics, handler }) => {
      messageHandlers.add(handler)
      topics.forEach((topic) => {
        subscribedTopics.add(topic)
      })
      // While the broker is down the topics wait on the list, and the connect
      // listener sends them when it answers.
      if (!client.connected) {
        return
      }
      await subscribeTopics(topics)
    },
    /*
     * With no connection, the "offline" publish would wait for a broker that
     * may never answer and hold up shutdown, so it is skipped and the client
     * is ended at once. A connection that drops during the publish gets the
     * same treatment after a short wait. Either way the broker's Last Will
     * marks the server offline on its own.
     */
    close: async () => {
      connectionState.isClosed = true
      clearInterval(heartbeatInterval)
      if (!client.connected) {
        await client.endAsync(true)
        return
      }
      const isOfflineSent = await Promise.race([
        client
          .publishAsync(availabilityTopic, "offline", {
            retain: true,
            qos: 1,
          })
          .then(
            () => true,
            () => false,
          ),
        new Promise<boolean>((resolve) => {
          setTimeout(
            () => resolve(false),
            CLOSE_WAIT_MILLISECONDS,
          ).unref()
        }),
      ])
      if (isOfflineSent && client.connected) {
        await client.endAsync()
        return
      }
      await client.endAsync(true)
    },
  }
}
