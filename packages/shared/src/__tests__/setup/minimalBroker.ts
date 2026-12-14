import { createServer, type Socket } from "node:net"

/**
 * Just enough of an MQTT 3.1.1 broker to prove what a real mqtt.js client
 * sends once a broker starts answering: it accepts every connection, records
 * each SUBSCRIBE and PUBLISH, and acknowledges them. It routes nothing and
 * keeps no sessions.
 */

export type ReceivedPublish = {
  topic: string
  payload: string
  isRetained: boolean
}

const PACKET_TYPE = {
  connect: 1,
  publish: 3,
  subscribe: 8,
  pingRequest: 12,
  disconnect: 14,
} as const

/** Reads MQTT's variable-length "remaining length", or null if incomplete. */
const readRemainingLength = (
  buffer: Buffer,
): { length: number; headerLength: number } | null => {
  const decode = (
    index: number,
    multiplier: number,
    length: number,
  ): { length: number; headerLength: number } | null => {
    if (index >= buffer.length || index > 4) {
      return null
    }
    const byte = buffer[index] ?? 0
    const nextLength = length + (byte & 0x7f) * multiplier
    return byte & 0x80
      ? decode(index + 1, multiplier * 128, nextLength)
      : { length: nextLength, headerLength: index + 1 }
  }
  return decode(1, 1, 0)
}

const readString = (buffer: Buffer, offset: number) => {
  const length = buffer.readUInt16BE(offset)
  return {
    value: buffer.toString(
      "utf8",
      offset + 2,
      offset + 2 + length,
    ),
    nextOffset: offset + 2 + length,
  }
}

const readSubscribedTopics = (
  body: Buffer,
  offset: number,
): string[] => {
  if (offset >= body.length) {
    return []
  }
  const { value, nextOffset } = readString(body, offset)
  // Each topic is followed by one options byte.
  return [value].concat(
    readSubscribedTopics(body, nextOffset + 1),
  )
}

export const startMinimalBroker = async ({
  port,
}: {
  port: number
}) => {
  const subscribedTopics: string[] = []
  const publishes: ReceivedPublish[] = []
  const sockets = new Set<Socket>()

  const handlePacket = ({
    socket,
    firstByte,
    body,
  }: {
    socket: Socket
    firstByte: number
    body: Buffer
  }) => {
    const packetType = firstByte >> 4
    if (packetType === PACKET_TYPE.connect) {
      socket.write(Buffer.from([0x20, 0x02, 0x00, 0x00]))
      return
    }
    if (packetType === PACKET_TYPE.publish) {
      const qos = (firstByte >> 1) & 0x03
      const { value: topic, nextOffset } = readString(
        body,
        0,
      )
      const payloadOffset =
        qos > 0 ? nextOffset + 2 : nextOffset
      publishes.push({
        topic,
        payload: body.toString("utf8", payloadOffset),
        isRetained: (firstByte & 0x01) === 1,
      })
      if (qos > 0) {
        socket.write(
          Buffer.concat([
            Buffer.from([0x40, 0x02]),
            body.subarray(nextOffset, nextOffset + 2),
          ]),
        )
      }
      return
    }
    if (packetType === PACKET_TYPE.subscribe) {
      const topics = readSubscribedTopics(body, 2)
      subscribedTopics.push(...topics)
      socket.write(
        Buffer.concat([
          Buffer.from([0x90, 2 + topics.length]),
          body.subarray(0, 2),
          Buffer.alloc(topics.length, 0x01),
        ]),
      )
      return
    }
    if (packetType === PACKET_TYPE.pingRequest) {
      socket.write(Buffer.from([0xd0, 0x00]))
      return
    }
    if (packetType === PACKET_TYPE.disconnect) {
      socket.end()
    }
  }

  const server = createServer((socket) => {
    sockets.add(socket)
    socket.on("close", () => {
      sockets.delete(socket)
    })
    socket.on("error", () => {})
    const pending = { buffer: Buffer.alloc(0) }
    socket.on("data", (chunk: Buffer) => {
      pending.buffer = Buffer.concat([
        pending.buffer,
        chunk,
      ])
      const drain = (): void => {
        const remaining = readRemainingLength(
          pending.buffer,
        )
        if (
          !remaining ||
          pending.buffer.length <
            remaining.headerLength + remaining.length
        ) {
          return
        }
        const end =
          remaining.headerLength + remaining.length
        handlePacket({
          socket,
          firstByte: pending.buffer[0] ?? 0,
          body: pending.buffer.subarray(
            remaining.headerLength,
            end,
          ),
        })
        pending.buffer = pending.buffer.subarray(end)
        drain()
      }
      drain()
    })
  })

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(port, "127.0.0.1", () => resolve())
  })

  return {
    subscribedTopics,
    publishes,
    close: () =>
      new Promise<void>((resolve) => {
        sockets.forEach((socket) => {
          socket.destroy()
        })
        server.close(() => resolve())
      }),
  }
}

/** A local port that nothing listens on, so a connection to it is refused. */
export const getRefusingPort = () =>
  new Promise<number>((resolve, reject) => {
    const server = createServer()
    server.once("error", reject)
    server.listen(0, "127.0.0.1", () => {
      const address = server.address()
      const port =
        typeof address === "object" && address
          ? address.port
          : 0
      server.close(() => resolve(port))
    })
  })
