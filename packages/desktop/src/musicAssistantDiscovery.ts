import { z } from "zod"
import {
  mapWithLimit,
  probePort,
} from "./serverDiscovery.ts"

/** The port of Music Assistant's own page, which says who it is. */
const musicAssistantPort = 8095
const infoTimeout = 2000
const concurrency = 128

/** Names a Music Assistant host commonly answers to, tried first. */
const wellKnownHosts = [
  "homeassistant.local",
  "musicassistant.local",
]

const infoSchema = z.object({
  server_id: z.string().min(1),
  schema_version: z.number(),
})

/** Ask an address whether Music Assistant runs there. */
export const isMusicAssistant = async (host: string) => {
  try {
    const response = await fetch(
      `http://${host.includes(":") ? `[${host}]` : host}:${musicAssistantPort}/info`,
      { signal: AbortSignal.timeout(infoTimeout) },
    )
    return (
      response.ok &&
      infoSchema.safeParse(await response.json()).success
    )
  } catch {
    return false
  }
}

/**
 * The host that runs Music Assistant, or `null`. The addresses this app
 * already knows are tried before the whole network is swept, so the usual
 * answer takes one request.
 */
export const findMusicAssistant = async ({
  knownHosts,
  networks,
  isPortOpen = probePort,
  identify = isMusicAssistant,
}: {
  knownHosts: string[]
  networks: string[]
  isPortOpen?: typeof probePort
  identify?: typeof isMusicAssistant
}) => {
  const findAmong = async (hosts: string[]) =>
    (
      await mapWithLimit({
        items: hosts,
        limit: concurrency,
        work: async (host) =>
          (await isPortOpen({
            host,
            port: musicAssistantPort,
          })) && (await identify(host))
            ? host
            : null,
      })
    ).find((host) => host !== null) ?? null
  return (
    (await findAmong(
      [...knownHosts, ...wellKnownHosts].filter(
        (host) => host !== "",
      ),
    )) ??
    (await findAmong(
      networks.flatMap((network) =>
        Array.from(
          { length: 254 },
          (_, index) => `${network}.${index + 1}`,
        ),
      ),
    ))
  )
}
