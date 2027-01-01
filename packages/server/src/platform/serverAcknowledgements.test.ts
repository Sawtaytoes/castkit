import {
  existsSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type {
  ChannelSnapshot,
  ViewDefinition,
} from "@castkit/sdk/contracts"
import { expect, onTestFinished, test, vi } from "vitest"
import { createServerAcknowledgements } from "./serverAcknowledgements.ts"

const createFile = () => {
  const directory = mkdtempSync(
    join(tmpdir(), "castkit-acknowledgements-"),
  )
  onTestFinished(() =>
    rmSync(directory, { recursive: true }),
  )
  return join(directory, "saved.json")
}
const channel = (
  pools: { name: string; usedPercent: number }[],
): ChannelSnapshot => ({
  id: "servers/live",
  type: "servers.v1",
  status: "ready",
  data: {
    hosts: [
      { id: "nas", name: "NAS", group: "Servers", pools },
    ],
  },
})
const view: ViewDefinition = {
  id: "desk",
  name: "Desk",
  layout: "adaptive",
  theme: "dark",
  access: "pin",
  isControlEnabled: true,
  panels: [
    {
      id: "alerts",
      specId: "servers",
      bindings: { data: "servers/live" },
      settings: { presentation: "alerts" },
    },
    {
      id: "gpus",
      specId: "gpu-work",
      bindings: { data: "servers/live" },
      settings: {},
    },
  ],
}
const key = "nas:pool:media"
const acknowledgeMedia = (
  acknowledgements: ReturnType<
    typeof createServerAcknowledgements
  >,
) =>
  acknowledgements.acknowledge({
    channel: channel([
      { name: "media", usedPercent: 90.2 },
    ]),
    key,
    settings: {},
  })
const readApplied = (
  acknowledgements: ReturnType<
    typeof createServerAcknowledgements
  >,
) =>
  acknowledgements.apply(view).panels[0]?.settings
    .acknowledgedServerIssues

test("a dismissed issue reaches only the servers panel and survives a restart", () => {
  const file = createFile()
  const onChanged = vi.fn()
  const acknowledgements = createServerAcknowledgements({
    file,
    onChanged,
  })
  expect(acknowledgements.apply(view)).toBe(view)
  expect(acknowledgeMedia(acknowledgements)).toBe(true)
  expect(onChanged).toHaveBeenCalledOnce()

  const restarted = createServerAcknowledgements({
    file,
    onChanged,
  })
  expect(readApplied(restarted)).toEqual({ [key]: 90 })
  expect(restarted.apply(view).panels[1]?.settings).toEqual(
    {},
  )
  expect(view.panels[0]?.settings).toEqual({
    presentation: "alerts",
  })
})

test("an issue the channel does not report cannot be dismissed", () => {
  const file = createFile()
  const acknowledgements = createServerAcknowledgements({
    file,
    onChanged: () => undefined,
  })
  expect(
    acknowledgements.acknowledge({
      channel: channel([
        { name: "media", usedPercent: 50 },
      ]),
      key,
      settings: {},
    }),
  ).toBe(false)
  expect(
    acknowledgements.acknowledge({
      channel: { ...channel([]), data: null },
      key,
      settings: {},
    }),
  ).toBe(false)
  expect(existsSync(file)).toBe(false)
})

test("a dismissed issue is forgotten after recovery, not after a small dip or a missing reading", () => {
  const acknowledgements = createServerAcknowledgements({
    onChanged: () => undefined,
  })
  acknowledgeMedia(acknowledgements)
  acknowledgements.observe(
    channel([{ name: "media", usedPercent: 88.5 }]),
  )
  acknowledgements.observe(channel([]))
  expect(readApplied(acknowledgements)).toEqual({
    [key]: 90,
  })
  acknowledgements.observe(
    channel([{ name: "media", usedPercent: 88 }]),
  )
  expect(readApplied(acknowledgements)).toEqual({})
})

test("a damaged file shows the issues again and does not stop the server", () => {
  const file = createFile()
  writeFileSync(file, "{broken")
  const warn = vi
    .spyOn(console, "warn")
    .mockImplementation(() => undefined)
  onTestFinished(() => warn.mockRestore())
  const acknowledgements = createServerAcknowledgements({
    file,
    onChanged: () => undefined,
  })
  expect(warn).toHaveBeenCalledOnce()
  expect(acknowledgeMedia(acknowledgements)).toBe(true)
})
