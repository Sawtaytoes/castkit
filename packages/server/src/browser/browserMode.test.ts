import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type {
  CommandHandler,
  MqttPublisher,
} from "@castkit/shared/mqtt/publisher"
import {
  afterEach,
  describe,
  expect,
  test,
  vi,
} from "vitest"
import { loadConfig } from "../config/env.ts"
import { createBrowserMode } from "./browserMode.ts"
import * as browserHub from "./hub.ts"

/**
 * The backlight LEVEL path through browser mode, with the broker swapped for a
 * recording stub: the two command sources, the loop guard, the restore on the
 * agent's availability, and the management-UI accessors.
 */

const BACKLIT_ID = "dev-backlit"
const EXTERNAL_ID = "dev-external"

const topicsFor = (deviceId: string) => ({
  levelCommand: `castkit/${deviceId}/backlight_level/set`,
  levelState: `castkit/${deviceId}/backlight_level`,
  brightnessCommand: `castkit/${deviceId}/backlight/brightness/set`,
  availability: `castkit/${deviceId}/backlight/available`,
})

const createRecordingPublisher = ({
  whenConnected = async () => {},
}: {
  whenConnected?: () => Promise<void>
} = {}) => {
  const published: {
    topic: string
    payload: string
    isRetained: boolean
  }[] = []
  const handlers: CommandHandler[] = []

  const publisher: MqttPublisher = {
    isEnabled: true,
    isConnected: true,
    whenConnected,
    whenSettled: async (settleMilliseconds) => {
      await whenConnected()
      await new Promise((resolve) => {
        setTimeout(resolve, settleMilliseconds)
      })
    },
    publish: async ({ topic, payload, isRetained }) => {
      published.push({
        topic,
        payload: String(payload),
        isRetained: isRetained ?? false,
      })
    },
    subscribe: async ({ handler }) => {
      handlers.push(handler)
    },
    close: async () => {},
  }

  return { publisher, published, handlers }
}

const startBrowserMode = async ({
  whenConnected,
}: {
  whenConnected?: () => Promise<void>
} = {}) => {
  const configDir = mkdtempSync(
    join(tmpdir(), "castkit-backlight-test-"),
  )
  const devicesFile = join(configDir, "devices.json")
  writeFileSync(
    devicesFile,
    JSON.stringify([
      {
        renderer: "browser",
        id: BACKLIT_ID,
        label: "Dev Backlit",
        mac: "aa:bb:cc:dd:ee:01",
        width: 480,
        height: 320,
        hasMqttBacklight: true,
      },
      {
        renderer: "browser",
        id: EXTERNAL_ID,
        label: "Dev External",
        mac: "aa:bb:cc:dd:ee:02",
        width: 480,
        height: 320,
        hasMqttBacklight: false,
      },
    ]),
  )
  const config = loadConfig({
    INKCAST_DEVICES_FILE: devicesFile,
    MQTT_BASE_TOPIC: "castkit",
  })
  const { publisher, published, handlers } =
    createRecordingPublisher({ whenConnected })
  const browserMode = createBrowserMode({
    config,
    publisher,
    getGlobalClockConfig: () => ({
      isTwelveHour: true,
      isNumericDate: false,
    }),
  })
  // With a pending broker connection, `start` cannot finish; the caller
  // awaits `starting` once it lets the broker answer.
  const starting = browserMode.start()
  if (!whenConnected) {
    await starting
  }

  const receive = async ({
    topic,
    payload,
  }: {
    topic: string
    payload: string
  }) => {
    await Promise.all(
      handlers.map((handler) =>
        handler({ topic, payload }),
      ),
    )
  }
  const publishedTo = (topic: string) =>
    published.filter((message) => message.topic === topic)

  return {
    browserMode,
    publisher,
    published,
    publishedTo,
    receive,
    starting,
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe("a command on backlight_level/set", () => {
  test("dims the panel at once and retains the level", async () => {
    const { publishedTo, receive } =
      await startBrowserMode()
    const topics = topicsFor(BACKLIT_ID)

    await receive({
      topic: topics.levelCommand,
      payload: "40",
    })

    expect(publishedTo(topics.brightnessCommand)).toEqual([
      {
        topic: topics.brightnessCommand,
        payload: "102",
        isRetained: false,
      },
    ])
    expect(publishedTo(topics.levelState)).toEqual([
      {
        topic: topics.levelState,
        payload: "40",
        isRetained: true,
      },
    ])
  })

  test("ignores a level outside 0–100", async () => {
    const { publishedTo, receive } =
      await startBrowserMode()
    const topics = topicsFor(BACKLIT_ID)

    await receive({
      topic: topics.levelCommand,
      payload: "140",
    })

    expect(publishedTo(topics.brightnessCommand)).toEqual(
      [],
    )
    expect(publishedTo(topics.levelState)).toEqual([])
  })

  test("does nothing for a device whose backlight is not on MQTT", async () => {
    const { publishedTo, receive } =
      await startBrowserMode()
    const topics = topicsFor(EXTERNAL_ID)

    await receive({
      topic: topics.levelCommand,
      payload: "40",
    })

    expect(publishedTo(topics.brightnessCommand)).toEqual(
      [],
    )
    expect(publishedTo(topics.levelState)).toEqual([])
  })
})

describe("a brightness command from the Home Assistant light", () => {
  test("updates the stored level without echoing the brightness", async () => {
    const { browserMode, publishedTo, receive } =
      await startBrowserMode()
    const topics = topicsFor(BACKLIT_ID)

    await receive({
      topic: topics.brightnessCommand,
      payload: "128",
    })

    expect(publishedTo(topics.brightnessCommand)).toEqual(
      [],
    )
    expect(publishedTo(topics.levelState)).toEqual([
      {
        topic: topics.levelState,
        payload: "50",
        isRetained: true,
      },
    ])
    expect(
      browserMode.getDeviceSettings(BACKLIT_ID),
    ).toEqual({
      backlightLevel: "50",
      backlightPower: "on",
      backlightEffective: "50",
    })
  })
})

describe("the backlight agent's availability", () => {
  test("the first online after start sends the stored level", async () => {
    const { publishedTo, receive } =
      await startBrowserMode()
    const topics = topicsFor(BACKLIT_ID)

    await receive({
      topic: topics.availability,
      payload: "online",
    })

    expect(publishedTo(topics.brightnessCommand)).toEqual([
      {
        topic: topics.brightnessCommand,
        payload: "255",
        isRetained: false,
      },
    ])
  })

  test("a repeated online does not re-send; an offline→online does", async () => {
    const { publishedTo, receive } =
      await startBrowserMode()
    const topics = topicsFor(BACKLIT_ID)

    await receive({
      topic: topics.levelCommand,
      payload: "40",
    })
    await receive({
      topic: topics.availability,
      payload: "online",
    })
    await receive({
      topic: topics.availability,
      payload: "online",
    })
    expect(
      publishedTo(topics.brightnessCommand).map(
        (message) => message.payload,
      ),
    ).toEqual(["102", "102"])

    await receive({
      topic: topics.availability,
      payload: "offline",
    })
    await receive({
      topic: topics.availability,
      payload: "online",
    })
    expect(
      publishedTo(topics.brightnessCommand).map(
        (message) => message.payload,
      ),
    ).toEqual(["102", "102", "102"])
  })

  test("a retained level that lands after the retained online still reaches the panel", async () => {
    const { publishedTo, receive } =
      await startBrowserMode()
    const topics = topicsFor(BACKLIT_ID)

    await receive({
      topic: topics.availability,
      payload: "online",
    })
    await receive({
      topic: topics.levelState,
      payload: "40",
    })

    expect(
      publishedTo(topics.brightnessCommand).map(
        (message) => message.payload,
      ),
    ).toEqual(["255", "102"])
    // A restore is not a fresh command: the retained state is not re-published.
    expect(publishedTo(topics.levelState)).toEqual([])
  })

  test("a retained level that lands while the agent is offline waits for online", async () => {
    const { publishedTo, receive } =
      await startBrowserMode()
    const topics = topicsFor(BACKLIT_ID)

    await receive({
      topic: topics.levelState,
      payload: "40",
    })
    expect(publishedTo(topics.brightnessCommand)).toEqual(
      [],
    )

    await receive({
      topic: topics.availability,
      payload: "online",
    })
    expect(
      publishedTo(topics.brightnessCommand).map(
        (message) => message.payload,
      ),
    ).toEqual(["102"])
  })

  test("a level set this run wins over a late retained restore", async () => {
    const { browserMode, receive } =
      await startBrowserMode()
    const topics = topicsFor(BACKLIT_ID)

    await receive({
      topic: topics.levelCommand,
      payload: "40",
    })
    await receive({
      topic: topics.levelState,
      payload: "80",
    })

    expect(
      browserMode.getDeviceSettings(BACKLIT_ID),
    ).toEqual({
      backlightLevel: "40",
      backlightPower: "on",
      backlightEffective: "40",
    })
  })
})

describe("the boot-time seed", () => {
  test("retains 100 for a backlit device with no retained level", async () => {
    vi.useFakeTimers()
    const { publishedTo } = await startBrowserMode()

    await vi.advanceTimersByTimeAsync(5_000)

    expect(
      publishedTo(topicsFor(BACKLIT_ID).levelState),
    ).toEqual([
      {
        topic: topicsFor(BACKLIT_ID).levelState,
        payload: "100",
        isRetained: true,
      },
    ])
    expect(
      publishedTo(topicsFor(EXTERNAL_ID).levelState),
    ).toEqual([])
  })
})

describe("the management-UI accessors", () => {
  test("read the level for a backlit device, nothing for an external one, null for a stranger", async () => {
    const { browserMode } = await startBrowserMode()

    expect(
      browserMode.getDeviceSettings(BACKLIT_ID),
    ).toEqual({
      backlightLevel: "100",
      backlightPower: "on",
      backlightEffective: "100",
    })
    expect(
      browserMode.getDeviceSettings(EXTERNAL_ID),
    ).toEqual({})
    expect(browserMode.getDeviceSettings("nope")).toBeNull()
  })

  test("a write publishes the level command, and refuses any other knob", async () => {
    const { browserMode, publishedTo } =
      await startBrowserMode()
    const topics = topicsFor(BACKLIT_ID)

    expect(
      await browserMode.setDeviceSetting({
        deviceId: BACKLIT_ID,
        kind: "backlightLevel",
        payload: "40",
      }),
    ).toBe(true)
    expect(publishedTo(topics.levelCommand)).toEqual([
      {
        topic: topics.levelCommand,
        payload: "40",
        isRetained: false,
      },
    ])

    expect(
      await browserMode.setDeviceSetting({
        deviceId: BACKLIT_ID,
        kind: "theme",
        payload: "Dark",
      }),
    ).toBe(false)
    expect(
      await browserMode.setDeviceSetting({
        deviceId: EXTERNAL_ID,
        kind: "backlightLevel",
        payload: "40",
      }),
    ).toBe(false)
  })
})

test("management power uses the legacy agent contract and tracks its reported state without changing brightness", async () => {
  const { browserMode, receive, publishedTo } =
    await startBrowserMode()
  await receive({
    topic: topicsFor(BACKLIT_ID).brightnessCommand,
    payload: "89",
  })
  expect(
    await browserMode.setDeviceSetting({
      deviceId: BACKLIT_ID,
      kind: "backlightPower",
      payload: "off",
    }),
  ).toBe(true)
  const powerTopic = `castkit/${BACKLIT_ID}/backlight/set`
  expect(publishedTo(powerTopic)).toEqual([
    {
      topic: powerTopic,
      payload: "OFF",
      isRetained: false,
    },
  ])
  await receive({
    topic: `castkit/${BACKLIT_ID}/backlight`,
    payload: "OFF",
  })
  expect(browserMode.getDeviceSettings(BACKLIT_ID)).toEqual(
    {
      backlightLevel: "35",
      backlightPower: "off",
      backlightEffective: "0",
    },
  )
  await receive({ topic: powerTopic, payload: "ON" })
  expect(browserMode.getDeviceSettings(BACKLIT_ID)).toEqual(
    {
      backlightLevel: "35",
      backlightPower: "on",
      backlightEffective: "35",
    },
  )
})

test("navigation broadcasts before MQTT persistence and cannot replay an older delayed acknowledgement", async () => {
  const createHub = vi.spyOn(browserHub, "createBrowserHub")
  const { browserMode, publisher, receive } =
    await startBrowserMode()
  const hub = createHub.mock.results[0]
    ?.value as ReturnType<
    typeof browserHub.createBrowserHub
  >
  const broadcast = vi.spyOn(hub, "broadcast")
  const acknowledgements = new Map<string, () => void>()
  vi.spyOn(publisher, "publish").mockImplementation(
    ({ payload }) =>
      new Promise<void>((resolve) => {
        acknowledgements.set(String(payload), resolve)
      }),
  )
  try {
    const first = receive({
      topic: `castkit/${BACKLIT_ID}/view/set`,
      payload: "Ambient",
    })
    const second = receive({
      topic: `castkit/${BACKLIT_ID}/view/set`,
      payload: "Calendar",
    })
    const views = () =>
      broadcast.mock.calls
        .filter(([event]) => event.message.type === "view")
        .map(([event]) => event.message)
    expect(views()).toEqual([
      { type: "view", view: "ambient" },
      { type: "view", view: "calendar" },
    ])
    acknowledgements.get("Calendar")?.()
    await second
    acknowledgements.get("Ambient")?.()
    await first
    expect(views()).toEqual([
      { type: "view", view: "ambient" },
      { type: "view", view: "calendar" },
    ])
  } finally {
    browserMode.stop()
    vi.restoreAllMocks()
  }
})

describe("a broker that is down at startup", () => {
  test("waits for the first connection before discovery and the retained-default seeds", async () => {
    vi.useFakeTimers()
    const connection = Promise.withResolvers<void>()
    const { published, publishedTo, starting } =
      await startBrowserMode({
        whenConnected: () => connection.promise,
      })
    /*
     * Longer than the seeding window. Counted from startup, it would close
     * with no retained value read and seed defaults over the saved ones.
     */
    await vi.advanceTimersByTimeAsync(10_000)
    expect(published).toEqual([])

    connection.resolve()
    await starting
    expect(
      published.some((message) =>
        message.topic.startsWith("homeassistant/"),
      ),
    ).toBe(true)
    const viewState = `castkit/${BACKLIT_ID}/view`
    expect(publishedTo(viewState)).toEqual([])
    await vi.advanceTimersByTimeAsync(5_000)
    expect(publishedTo(viewState)).toHaveLength(1)
  })
})
