import type { ChildProcessWithoutNullStreams } from "node:child_process"
import { EventEmitter } from "node:events"
import { PassThrough } from "node:stream"
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest"
import { createMusicPlayer } from "./musicPlayer.ts"
import { defaultMusicPlayerSettings } from "./musicPlayerSettings.ts"

const settings = {
  ...defaultMusicPlayerSettings,
  isEnabled: true,
  host: "192.0.2.1",
  name: "Office",
  playerId: "castkit-1",
  delayMs: 20,
}

const createProgram = () => {
  const stdin = new PassThrough()
  const stdout = new PassThrough()
  const written: string[] = []
  stdin.on("data", (chunk: Buffer) => {
    written.push(chunk.toString())
  })
  const events = Object.assign(new EventEmitter(), {
    stdin,
    stdout,
    stderr: new PassThrough(),
    kill: vi.fn(),
  })
  return {
    process:
      events as unknown as ChildProcessWithoutNullStreams,
    exit: (code: number) => events.emit("exit", code, null),
    readCommands: () =>
      written
        .join("")
        .split("\n")
        .filter((line) => line !== "")
        .map((line) => JSON.parse(line)),
    report: async (event: unknown) => {
      stdout.write(
        `${typeof event === "string" ? event : JSON.stringify(event)}\n`,
      )
      await vi.advanceTimersByTimeAsync(1)
    },
    isInputEnded: () => stdin.writableEnded,
    kill: events.kill,
  }
}

const setUp = () => {
  const programs: ReturnType<typeof createProgram>[] = []
  const onControlsChanged = vi.fn()
  const player = createMusicPlayer({
    programPath: "castkit-player",
    appVersion: "1.2.3",
    onStatusChanged: vi.fn(),
    onControlsChanged,
    log: vi.fn(),
    start: () => {
      const program = createProgram()
      programs.push(program)
      return program.process
    },
  })
  const readProgram = (index: number) => {
    const program = programs[index]
    if (!program) {
      throw new Error(`Program ${index} was not started.`)
    }
    return program
  }
  return {
    player,
    programs,
    readProgram,
    onControlsChanged,
  }
}

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe(createMusicPlayer.name, () => {
  test("nothing runs while it is off", () => {
    const { player, programs } = setUp()
    player.apply(defaultMusicPlayerSettings)
    expect(programs).toHaveLength(0)
    expect(player.readStatus()).toEqual({ kind: "off" })
  })

  test("turning it on starts the program and connects with the saved controls", async () => {
    const { player, readProgram } = setUp()
    player.apply(settings)
    await vi.advanceTimersByTimeAsync(1)
    expect(readProgram(0).readCommands()).toEqual([
      {
        command: "connect",
        settings: {
          serverUrl: "ws://192.0.2.1:8927/sendspin",
          playerId: "castkit-1",
          name: "Office",
          appVersion: "1.2.3",
          outputId: null,
          volume: 50,
          isMuted: false,
          delayMs: 20,
        },
      },
    ])
  })

  test("the status follows the program, and a line that is not an event is ignored", async () => {
    const { player, readProgram } = setUp()
    player.apply(settings)
    await readProgram(0).report({ event: "connected" })
    expect(player.readStatus()).toEqual({ kind: "ready" })
    await readProgram(0).report("not JSON")
    await readProgram(0).report({
      event: "playing",
      codec: "flac",
      sampleRate: 96000,
      bitDepth: 24,
      outputName: "Speakers",
    })
    expect(player.readStatus()).toMatchObject({
      kind: "playing",
      sampleRate: 96000,
      bitDepth: 24,
    })
    await readProgram(0).report({ event: "stopped" })
    expect(player.readStatus()).toEqual({ kind: "ready" })
  })

  test("the reason it failed stays while it tries again", async () => {
    const { player, readProgram } = setUp()
    player.apply(settings)
    await readProgram(0).report({
      event: "failed",
      message: "No answer.",
    })
    await readProgram(0).report({ event: "connecting" })
    expect(player.readStatus()).toEqual({
      kind: "failed",
      message: "No answer.",
    })
  })

  test("a new delay does not reconnect, and one from Music Assistant is not sent back", async () => {
    const { player, readProgram, onControlsChanged } =
      setUp()
    player.apply(settings)
    player.apply({ ...settings, delayMs: 35 })
    await vi.advanceTimersByTimeAsync(1)
    expect(readProgram(0).readCommands().slice(1)).toEqual([
      { command: "set-delay", delayMs: 35 },
    ])
    await readProgram(0).report({
      event: "controls",
      volume: 30,
      isMuted: false,
      delayMs: 80,
    })
    expect(onControlsChanged).toHaveBeenCalledWith({
      volume: 30,
      isMuted: false,
      delayMs: 80,
    })
    player.apply({ ...settings, volume: 30, delayMs: 80 })
    await vi.advanceTimersByTimeAsync(1)
    expect(readProgram(0).readCommands()).toHaveLength(2)
  })

  test("a new output connects again, in the same program", async () => {
    const { player, programs, readProgram } = setUp()
    player.apply(settings)
    player.apply({
      ...settings,
      output: { id: "wasapi:1", name: "DAC" },
    })
    await vi.advanceTimersByTimeAsync(1)
    expect(programs).toHaveLength(1)
    expect(readProgram(0).readCommands()[1]).toMatchObject({
      command: "connect",
      settings: { outputId: "wasapi:1" },
    })
  })

  test("a program that ends by itself starts again with the latest controls", async () => {
    const { player, programs, readProgram } = setUp()
    player.apply(settings)
    await readProgram(0).report({
      event: "controls",
      volume: 12,
      isMuted: true,
      delayMs: 7,
    })
    readProgram(0).exit(1)
    expect(player.readStatus()).toMatchObject({
      kind: "failed",
    })
    await vi.advanceTimersByTimeAsync(5001)
    expect(programs).toHaveLength(2)
    expect(readProgram(1).readCommands()[0]).toMatchObject({
      settings: { volume: 12, isMuted: true, delayMs: 7 },
    })
  })

  test("turning it off ends the program's input, and it does not come back", async () => {
    const { player, programs, readProgram } = setUp()
    player.apply(settings)
    player.apply({ ...settings, isEnabled: false })
    expect(readProgram(0).isInputEnded()).toBe(true)
    expect(player.readStatus()).toEqual({ kind: "off" })
    readProgram(0).exit(0)
    await vi.advanceTimersByTimeAsync(6000)
    expect(programs).toHaveLength(1)
    expect(player.readStatus()).toEqual({ kind: "off" })
  })

  test("a stopped program that does not end is ended after 2 seconds", async () => {
    const { player, readProgram } = setUp()
    player.apply(settings)
    player.stop()
    await vi.advanceTimersByTimeAsync(1999)
    expect(readProgram(0).kill).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(readProgram(0).kill).toHaveBeenCalledOnce()
  })

  test("a stopped program that ends by itself is left alone", async () => {
    const { player, readProgram } = setUp()
    player.apply(settings)
    player.stop()
    readProgram(0).exit(0)
    await vi.advanceTimersByTimeAsync(3000)
    player.endStopping()
    expect(readProgram(0).kill).not.toHaveBeenCalled()
  })

  test("quitting, or turning it on again, ends a stopped program at once", () => {
    const { player, programs, readProgram } = setUp()
    player.apply(settings)
    player.apply({ ...settings, isEnabled: false })
    player.apply(settings)
    expect(programs).toHaveLength(2)
    expect(readProgram(0).kill).toHaveBeenCalledOnce()
    expect(readProgram(1).kill).not.toHaveBeenCalled()
    player.stop()
    player.endStopping()
    expect(readProgram(1).kill).toHaveBeenCalledOnce()
  })

  test("the outputs are listed by a program of their own", async () => {
    const { player, readProgram } = setUp()
    const listing = player.listOutputs()
    await readProgram(0).report({
      event: "outputs",
      outputs: [
        {
          id: "wasapi:1",
          name: "Speakers",
          isDefault: true,
        },
      ],
    })
    await expect(listing).resolves.toEqual([
      { id: "wasapi:1", name: "Speakers", isDefault: true },
    ])
    expect(readProgram(0).isInputEnded()).toBe(true)
    expect(player.readStatus()).toEqual({ kind: "off" })
  })

  test("a program that never answers gives an empty list", async () => {
    const { player } = setUp()
    const listing = player.listOutputs()
    await vi.advanceTimersByTimeAsync(5001)
    await expect(listing).resolves.toEqual([])
  })
})
