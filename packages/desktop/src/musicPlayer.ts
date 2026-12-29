import {
  type ChildProcessWithoutNullStreams,
  spawn,
} from "node:child_process"
import { createInterface } from "node:readline"
import { z } from "zod"
import {
  buildSendspinUrl,
  type MusicPlayerSettings,
  type MusicPlayerStatus,
} from "./musicPlayerSettings.ts"

// A player program that ends by itself is started again after this long.
const restartDelay = 5000
const listTimeout = 5000
// A program that was told to stop is ended after this long. A sound driver
// can hold it, and it must not play on, or keep the player's id, unseen.
const stopTimeout = 2000

const soundOutputSchema = z.object({
  id: z.string().min(1).max(500),
  name: z.string().transform((name) => name.slice(0, 200)),
  isDefault: z.boolean(),
})

/** A sound output of this computer. */
export type SoundOutput = z.infer<typeof soundOutputSchema>

// The events `player/src/messages.rs` writes, one JSON object per line.
const playerEventSchema = z.discriminatedUnion("event", [
  z.object({ event: z.literal("connecting") }),
  z.object({ event: z.literal("connected") }),
  z.object({
    event: z.literal("playing"),
    codec: z.string(),
    sampleRate: z.number(),
    bitDepth: z.number(),
    outputName: z.string(),
  }),
  z.object({ event: z.literal("stopped") }),
  z.object({
    event: z.literal("failed"),
    message: z.string(),
  }),
  z.object({
    event: z.literal("controls"),
    volume: z.number().int().min(0).max(100),
    isMuted: z.boolean(),
    delayMs: z.number().int().min(0),
  }),
  z.object({
    event: z.literal("outputs"),
    outputs: z.array(soundOutputSchema),
  }),
])

type PlayerEvent = z.infer<typeof playerEventSchema>

const readEvent = (line: string): PlayerEvent | null => {
  try {
    const parsed = playerEventSchema.safeParse(
      JSON.parse(line),
    )
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/** The controls Music Assistant and this app share. */
export type PlayerControls = Pick<
  MusicPlayerSettings,
  "volume" | "isMuted" | "delayMs"
>

const startProgram = (filePath: string) =>
  spawn(filePath, [], {
    stdio: ["pipe", "pipe", "pipe"],
    // No console window flashes up on Windows.
    windowsHide: true,
  })

const isSameConnection = ({
  previous,
  next,
}: {
  previous: MusicPlayerSettings
  next: MusicPlayerSettings
}) =>
  previous.host === next.host &&
  previous.port === next.port &&
  previous.name === next.name &&
  previous.playerId === next.playerId &&
  previous.output?.id === next.output?.id

/**
 * This computer as a Music Assistant player. The player is a small native
 * program beside the app, not a browser page: it plays 24-bit audio at the
 * sound output's own rate, and no window has to stay open for it. This
 * process starts it, tells it what to do, and starts it again if it ends.
 */
export const createMusicPlayer = ({
  programPath,
  appVersion,
  onStatusChanged,
  onControlsChanged,
  log,
  start = startProgram,
}: {
  programPath: string
  appVersion: string
  onStatusChanged: () => void
  /** Music Assistant, or the player itself, changed a shared control. */
  onControlsChanged: (controls: PlayerControls) => void
  log: (message: string) => void
  start?: (
    filePath: string,
  ) => ChildProcessWithoutNullStreams
}) => {
  const current: {
    status: MusicPlayerStatus
    program: ChildProcessWithoutNullStreams | null
    settings: MusicPlayerSettings | null
    restartTimer?: ReturnType<typeof setTimeout>
  } = {
    status: { kind: "off" },
    program: null,
    settings: null,
  }

  // Programs told to stop that have not ended yet.
  const stopping = new Set<ChildProcessWithoutNullStreams>()

  /** End every program that was told to stop, now. */
  const endStopping = () => {
    stopping.forEach((program) => {
      program.kill()
    })
  }

  const setStatus = (status: MusicPlayerStatus) => {
    current.status = status
    onStatusChanged()
  }

  const send = (command: Record<string, unknown>) => {
    current.program?.stdin.write(
      `${JSON.stringify(command)}\n`,
    )
  }

  const connect = (settings: MusicPlayerSettings) => {
    send({
      command: "connect",
      settings: {
        serverUrl: buildSendspinUrl(settings),
        playerId: settings.playerId,
        name: settings.name,
        appVersion,
        outputId: settings.output?.id ?? null,
        volume: settings.volume,
        isMuted: settings.isMuted,
        delayMs: settings.delayMs,
      },
    })
  }

  const handleEvent = (event: PlayerEvent) => {
    switch (event.event) {
      case "connecting":
        // While it retries, the reason it failed stays on screen.
        if (current.status.kind !== "failed") {
          setStatus({ kind: "connecting" })
        }
        return
      case "connected":
      case "stopped":
        setStatus({ kind: "ready" })
        return
      case "playing":
        setStatus({
          kind: "playing",
          codec: event.codec,
          sampleRate: event.sampleRate,
          bitDepth: event.bitDepth,
          outputName: event.outputName,
        })
        return
      case "failed":
        if (
          current.status.kind !== "failed" ||
          current.status.message !== event.message
        ) {
          log(`The music player: ${event.message}`)
        }
        setStatus({
          kind: "failed",
          message: event.message.slice(0, 300),
        })
        return
      case "controls": {
        const controls = {
          volume: event.volume,
          isMuted: event.isMuted,
          delayMs: event.delayMs,
        }
        if (current.settings) {
          current.settings = {
            ...current.settings,
            ...controls,
          }
        }
        onControlsChanged(controls)
        return
      }
      case "outputs":
        return
    }
  }

  const stop = () => {
    clearTimeout(current.restartTimer)
    current.settings = null
    const program = current.program
    current.program = null
    if (!program) {
      return
    }
    stopping.add(program)
    const timer = setTimeout(() => {
      program.kill()
    }, stopTimeout)
    program.once("exit", () => {
      clearTimeout(timer)
      stopping.delete(program)
    })
    // The program closes its connection and ends when its input ends.
    program.stdin.end()
  }

  const run = (settings: MusicPlayerSettings) => {
    clearTimeout(current.restartTimer)
    // Two programs must not connect with one player id.
    endStopping()
    const program = start(programPath)
    current.program = program
    const finish = (reason: string) => {
      if (current.program !== program) {
        return
      }
      current.program = null
      log(`The music player ended: ${reason}`)
      setStatus({
        kind: "failed",
        message: "The player program stopped.",
      })
      current.restartTimer = setTimeout(() => {
        if (current.settings) {
          run(current.settings)
        }
      }, restartDelay)
    }
    program.once("error", (error) => finish(String(error)))
    program.once("exit", (code, signal) =>
      finish(`exit ${code ?? signal}`),
    )
    // A write to a program that just ended fails here; `exit` reports it.
    program.stdin.on("error", () => undefined)
    createInterface({ input: program.stdout }).on(
      "line",
      (line) => {
        const event = readEvent(line)
        if (event && current.program === program) {
          handleEvent(event)
        }
      },
    )
    createInterface({ input: program.stderr }).on(
      "line",
      (line) => log(`The music player: ${line}`),
    )
    connect(settings)
  }

  /** Start, change, or stop the player to match the settings. */
  const apply = (settings: MusicPlayerSettings) => {
    if (!settings.isEnabled) {
      stop()
      if (current.status.kind !== "off") {
        setStatus({ kind: "off" })
      }
      return
    }
    const previous = current.settings
    current.settings = settings
    if (!current.program) {
      setStatus({ kind: "connecting" })
      run(settings)
      return
    }
    if (
      previous === null ||
      !isSameConnection({ previous, next: settings })
    ) {
      setStatus({ kind: "connecting" })
      connect(settings)
      return
    }
    if (previous.delayMs !== settings.delayMs) {
      send({
        command: "set-delay",
        delayMs: settings.delayMs,
      })
    }
  }

  /**
   * This computer's sound outputs, read by a program of its own, so the list
   * is there before the player is turned on.
   */
  const listOutputs = () =>
    new Promise<SoundOutput[]>((resolve) => {
      const program = start(programPath)
      const finish = (outputs: SoundOutput[]) => {
        clearTimeout(timer)
        program.stdin.end()
        resolve(outputs)
      }
      const timer = setTimeout(() => {
        log(
          "The sound outputs could not be listed in time.",
        )
        finish([])
        program.kill()
      }, listTimeout)
      program.once("error", (error) => {
        log(
          `The sound outputs could not be listed: ${String(error)}`,
        )
        finish([])
      })
      program.once("exit", () => finish([]))
      program.stdin.on("error", () => undefined)
      program.stderr.resume()
      createInterface({ input: program.stdout }).on(
        "line",
        (line) => {
          const event = readEvent(line)
          if (event?.event === "outputs") {
            finish(event.outputs)
          }
        },
      )
      program.stdin.write(
        `${JSON.stringify({ command: "list-outputs" })}\n`,
      )
    })

  return {
    apply,
    listOutputs,
    readStatus: () => current.status,
    /** Connect again at once, for a computer that just woke from sleep. */
    reconnect: () => send({ command: "reconnect" }),
    stop,
    endStopping,
  }
}
