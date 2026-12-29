import {
  Accordion,
  Button,
  Field,
  Picker,
  type PickerOption,
  Slider,
  Switch,
} from "@charcuterie/ui"
import { useEffect, useState } from "react"
import type { SoundOutput } from "../musicPlayer.ts"
import {
  describeMusicPlayerStatus,
  longestDelay,
  type MusicPlayerChange,
} from "../musicPlayerSettings.ts"
import { readDesktopBridge } from "./desktopBridge.ts"
import type { MusicPlayerSnapshot } from "./settingsApi.ts"

const defaultOutputValue = "default"
const outputPrefix = "output:"
/** The slider covers what speakers need; the number box reaches further. */
const sliderRange = 500

/**
 * This computer as a Music Assistant player: the switch, the sync delay, and
 * where to connect and play. Every change takes effect at once, and a delay
 * changed in Music Assistant shows here too.
 */
export const MusicPlayerPanel = ({
  musicPlayer,
  isSendingAllAudio,
}: {
  musicPlayer: MusicPlayerSnapshot
  /** This computer also sends everything it plays to Music Assistant. */
  isSendingAllAudio: boolean
}) => {
  const { settings, status } = musicPlayer
  const [host, setHost] = useState(settings.host)
  const [port, setPort] = useState(String(settings.port))
  const [name, setName] = useState(settings.name)
  const [delay, setDelay] = useState(
    String(settings.delayMs),
  )
  const [outputs, setOutputs] = useState<SoundOutput[]>([])
  const [error, setError] = useState<string | null>(null)
  const [isStarting, setIsStarting] = useState(false)
  // The switch keeps its own state, so a refused change remounts it.
  const [switchVersion, setSwitchVersion] = useState(0)

  useEffect(() => {
    void readDesktopBridge()
      .listSoundOutputs()
      .then(setOutputs)
  }, [])
  // Follow what the app or Music Assistant changed.
  useEffect(() => setHost(settings.host), [settings.host])
  useEffect(() => setName(settings.name), [settings.name])
  useEffect(
    () => setDelay(String(settings.delayMs)),
    [settings.delayMs],
  )

  const save = async (change: MusicPlayerChange) => {
    const result =
      await readDesktopBridge().saveMusicPlayer(change)
    setError(result.isDone ? null : result.error)
    return result.isDone
  }

  const setEnabled = async (isEnabled: boolean) => {
    setIsStarting(isEnabled && settings.host === "")
    const isDone = await save({ isEnabled })
    setIsStarting(false)
    if (!isDone) {
      setSwitchVersion((version) => version + 1)
    }
  }

  const saveDelay = (delayMs: number) => {
    const next = Math.min(
      Math.max(delayMs, 0),
      longestDelay,
    )
    setDelay(String(next))
    void save({ delayMs: next })
  }

  // Steps count from the number on screen, so quick clicks all add up.
  const stepDelay = (step: number) => {
    const shown = /^\d{1,4}$/.test(delay.trim())
      ? Number(delay.trim())
      : settings.delayMs
    saveDelay(shown + step)
  }

  const outputOptions: PickerOption[] = [
    {
      value: defaultOutputValue,
      label: "The default output",
    },
    ...outputs.map((output) => ({
      value: `${outputPrefix}${output.id}`,
      label: output.name,
    })),
    ...(settings.output !== null &&
    outputs.every(
      (output) => output.id !== settings.output?.id,
    )
      ? [
          {
            value: `${outputPrefix}${settings.output.id}`,
            label: `${settings.output.name} (not connected)`,
            textValue: settings.output.name,
          },
        ]
      : []),
  ]

  const statusText = isStarting
    ? "Looking for Music Assistant on this network…"
    : describeMusicPlayerStatus({
        status,
        name: settings.name,
      })
  const isUnsaved =
    host !== settings.host ||
    port !== String(settings.port) ||
    name !== settings.name

  return (
    <div className="settings-stack">
      <Switch
        key={`${settings.isEnabled}-${switchVersion}`}
        label="Make this computer a player"
        isChecked={settings.isEnabled}
        isDisabled={isStarting}
        onChange={(isEnabled) => void setEnabled(isEnabled)}
      />
      {statusText ? (
        <p
          role="status"
          title={statusText}
          className={
            status.kind === "failed" && !isStarting
              ? "settings-error"
              : "settings-muted settings-status-line"
          }
        >
          {statusText}
        </p>
      ) : null}
      {error ? (
        <p className="settings-error" role="alert">
          {error}
        </p>
      ) : null}
      {settings.isEnabled && isSendingAllAudio ? (
        <p className="settings-error" role="note">
          This computer also sends everything it plays. Do
          not play that on a group with this computer, or
          the sound loops.
        </p>
      ) : null}
      {settings.isEnabled ? (
        <>
          <Slider
            label="Sync delay"
            isLabelVisible
            isValueShown
            min={0}
            max={Math.max(sliderRange, settings.delayMs)}
            step={1}
            value={settings.delayMs}
            valueFormat={(value) => `${value} ms`}
            onChange={(value) => setDelay(String(value))}
            onChangeEnd={saveDelay}
          />
          <form
            className="settings-delay"
            onSubmit={(event) => {
              event.preventDefault()
              if (/^\d{1,4}$/.test(delay.trim())) {
                saveDelay(Number(delay.trim()))
              } else {
                setError(
                  `Enter a delay from 0 to ${longestDelay} ms.`,
                )
              }
            }}
          >
            <Button
              size="sm"
              appearance="outline"
              aria-label="10 ms less"
              onClick={() => stepDelay(-10)}
            >
              −10
            </Button>
            <Button
              size="sm"
              appearance="outline"
              aria-label="1 ms less"
              onClick={() => stepDelay(-1)}
            >
              −1
            </Button>
            <input
              className="settings-input"
              aria-label="Sync delay in milliseconds"
              value={delay}
              inputMode="numeric"
              autoComplete="off"
              onChange={(event) =>
                setDelay(event.target.value)
              }
            />
            <Button
              size="sm"
              appearance="outline"
              aria-label="1 ms more"
              onClick={() => stepDelay(1)}
            >
              +1
            </Button>
            <Button
              size="sm"
              appearance="outline"
              aria-label="10 ms more"
              onClick={() => stepDelay(10)}
            >
              +10
            </Button>
          </form>
          <p className="settings-muted settings-field-note">
            Raise it when this computer sounds later than
            the other speakers. Music Assistant shows the
            same number.
          </p>
        </>
      ) : null}
      <Accordion
        headingLevel={3}
        items={[
          {
            key: "connection",
            label: "Sound output, name, and address",
            content: (
              <div className="settings-stack">
                <Field
                  label="Sound output"
                  description="The best quality is this output's own format in the system's sound settings."
                >
                  <Picker
                    label="Sound output"
                    options={outputOptions}
                    value={
                      settings.output === null
                        ? defaultOutputValue
                        : `${outputPrefix}${settings.output.id}`
                    }
                    onChange={(value) => {
                      const output = outputs.find(
                        ({ id }) =>
                          `${outputPrefix}${id}` === value,
                      )
                      if (output) {
                        void save({
                          output: {
                            id: output.id,
                            name: output.name,
                          },
                        })
                      } else if (
                        value === defaultOutputValue
                      ) {
                        void save({ output: null })
                      }
                    }}
                  />
                </Field>
                <form
                  className="settings-stack"
                  onSubmit={(event) => {
                    event.preventDefault()
                    if (!/^\d{1,5}$/.test(port.trim())) {
                      setError(
                        "Enter a port from 1 to 65535.",
                      )
                      return
                    }
                    void save({
                      host: host.trim(),
                      port: Number(port.trim()),
                      ...(name.trim() === ""
                        ? {}
                        : { name: name.trim() }),
                    })
                  }}
                >
                  <Field
                    label="Name in Music Assistant"
                    description="Empty uses this computer's own name."
                  >
                    <input
                      className="settings-input"
                      value={name}
                      maxLength={60}
                      autoComplete="off"
                      onChange={(event) =>
                        setName(event.target.value)
                      }
                    />
                  </Field>
                  <Field
                    label="Music Assistant address"
                    description="Empty until CastKit finds it on this network."
                  >
                    <input
                      className="settings-input"
                      value={host}
                      autoComplete="off"
                      onChange={(event) =>
                        setHost(event.target.value)
                      }
                    />
                  </Field>
                  <Field label="Sendspin port">
                    <input
                      className="settings-input"
                      value={port}
                      inputMode="numeric"
                      autoComplete="off"
                      onChange={(event) =>
                        setPort(event.target.value)
                      }
                    />
                  </Field>
                  <div>
                    <Button
                      type="submit"
                      intent="accent"
                      isDisabled={!isUnsaved}
                    >
                      Save
                    </Button>
                  </div>
                </form>
              </div>
            ),
          },
        ]}
      />
    </div>
  )
}
