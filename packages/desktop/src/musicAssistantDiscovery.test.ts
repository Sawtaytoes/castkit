import { describe, expect, test, vi } from "vitest"
import { findMusicAssistant } from "./musicAssistantDiscovery.ts"

describe(findMusicAssistant.name, () => {
  test("a known address that answers is used without a sweep", async () => {
    const isPortOpen = vi.fn(async () => true)
    await expect(
      findMusicAssistant({
        knownHosts: ["", "192.0.2.7"],
        networks: ["192.0.2"],
        isPortOpen,
        identify: async (host) => host === "192.0.2.7",
      }),
    ).resolves.toBe("192.0.2.7")
    expect(isPortOpen).toHaveBeenCalledTimes(3)
  })

  test("the sweep skips an open port that is not Music Assistant", async () => {
    await expect(
      findMusicAssistant({
        knownHosts: [],
        networks: ["192.0.2"],
        isPortOpen: async ({ host }) =>
          ["192.0.2.3", "192.0.2.9"].includes(host),
        identify: async (host) => host === "192.0.2.9",
      }),
    ).resolves.toBe("192.0.2.9")
  })

  test("no server is null", async () => {
    await expect(
      findMusicAssistant({
        knownHosts: ["192.0.2.7"],
        networks: ["192.0.2"],
        isPortOpen: async () => false,
        identify: async () => true,
      }),
    ).resolves.toBeNull()
  })
})
