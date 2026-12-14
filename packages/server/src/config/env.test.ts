import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "vitest"
import { loadConfig } from "./env.ts"

const writeDevicesFile = (devices: readonly unknown[]) => {
  const directory = mkdtempSync(
    join(tmpdir(), "castkit-devices-"),
  )
  const devicesFile = join(directory, "devices.json")
  writeFileSync(devicesFile, JSON.stringify(devices))
  return devicesFile
}

const BASE_DEVICE = {
  id: "frame",
  label: "Frame",
  mac: "02:00:00:00:00:09",
  width: 1600,
  height: 1200,
  colorMode: "spectra6",
}

test("reads a device's photoPeople seed list", () => {
  const config = loadConfig({
    INKCAST_DEVICES_FILE: writeDevicesFile([
      {
        ...BASE_DEVICE,
        photoPeople: ["Ada", "Grace", "Alan"],
      },
    ]),
  })

  expect(config.devices[0]?.photoPeople).toEqual([
    "Ada",
    "Grace",
    "Alan",
  ])
})

test("reads a four-gray device and gives it the four-level palette", () => {
  const config = loadConfig({
    INKCAST_DEVICES_FILE: writeDevicesFile([
      {
        ...BASE_DEVICE,
        width: 800,
        height: 480,
        colorMode: "grayscale4",
        imageDelivery: "http-pull",
      },
    ]),
  })

  expect(config.devices[0]?.colorMode).toBe("grayscale4")
  expect(config.devices[0]?.palette).toEqual([
    [0, 0, 0],
    [85, 85, 85],
    [144, 144, 144],
    [255, 255, 255],
  ])
})

test("keeps grayscale meaning the sixteen-level palette", () => {
  const config = loadConfig({
    INKCAST_DEVICES_FILE: writeDevicesFile([
      { ...BASE_DEVICE, colorMode: "grayscale" },
    ]),
  })

  expect(config.devices[0]?.palette).toHaveLength(16)
})

test("reads a four-gray browser device", () => {
  const config = loadConfig({
    INKCAST_DEVICES_FILE: writeDevicesFile([
      {
        renderer: "browser",
        id: "gray-kiosk",
        label: "Gray Kiosk",
        mac: "02:00:00:00:00:11",
        width: 800,
        height: 480,
        color: "grayscale4",
      },
    ]),
  })

  expect(config.browserDevices[0]?.color).toBe("grayscale4")
})

test("rejects a color mode that names no palette", () => {
  expect(() =>
    loadConfig({
      INKCAST_DEVICES_FILE: writeDevicesFile([
        { ...BASE_DEVICE, colorMode: "grayscale8" },
      ]),
    }),
  ).toThrow()
})

test("leaves photoPeople undefined when a device omits it", () => {
  const config = loadConfig({
    INKCAST_DEVICES_FILE: writeDevicesFile([BASE_DEVICE]),
  })

  expect(config.devices[0]?.photoPeople).toBeUndefined()
})

test("rejects photoPeople written as a comma string", () => {
  expect(() =>
    loadConfig({
      INKCAST_DEVICES_FILE: writeDevicesFile([
        { ...BASE_DEVICE, photoPeople: "Ada, Grace" },
      ]),
    }),
  ).toThrow()
})

test("reads deployment-configured external browser views", () => {
  const config = loadConfig({
    INKCAST_DEVICES_FILE: writeDevicesFile([
      {
        renderer: "browser",
        id: "workbench",
        label: "Workbench Display",
        mac: "02:00:00:00:00:10",
        width: 480,
        height: 320,
        externalViews: [
          {
            name: "Disc App",
            url: "https://example.com/kiosk",
          },
          {
            name: "Spool App",
            url: "https://example.com/spools",
            zoom: 1.5,
          },
        ],
      },
    ]),
  })

  expect(config.browserDevices[0]?.externalViews).toEqual([
    {
      name: "Disc App",
      url: "https://example.com/kiosk",
    },
    {
      name: "Spool App",
      url: "https://example.com/spools",
      zoom: 1.5,
    },
  ])
})

test("rejects an external view zoom outside 0.5 to 4", () => {
  expect(() =>
    loadConfig({
      INKCAST_DEVICES_FILE: writeDevicesFile([
        {
          renderer: "browser",
          id: "workbench",
          label: "Workbench Display",
          mac: "02:00:00:00:00:10",
          width: 480,
          height: 320,
          externalViews: [
            {
              name: "Spool App",
              url: "https://example.com/spools",
              zoom: 10,
            },
          ],
        },
      ]),
    }),
  ).toThrow()
})

const writeExternalViewDevice = (externalView: unknown) =>
  writeDevicesFile([
    {
      renderer: "browser",
      id: "workbench",
      label: "Workbench Display",
      mac: "02:00:00:00:00:10",
      width: 480,
      height: 320,
      externalViews: [externalView],
    },
  ])

test("reads an external view's health URL", () => {
  const config = loadConfig({
    INKCAST_DEVICES_FILE: writeExternalViewDevice({
      name: "Spool App",
      url: "https://example.com/spools",
      healthUrl: "https://example.com/spools/health",
    }),
  })

  expect(config.browserDevices[0]?.externalViews).toEqual([
    {
      name: "Spool App",
      url: "https://example.com/spools",
      healthUrl: "https://example.com/spools/health",
    },
  ])
})

test("rejects an external view health URL that is not absolute", () => {
  expect(() =>
    loadConfig({
      INKCAST_DEVICES_FILE: writeExternalViewDevice({
        name: "Spool App",
        url: "https://example.com/spools",
        healthUrl: "/health",
      }),
    }),
  ).toThrow()
})

test("reads a browser display's ordered view list and local drawer choice", () => {
  const config = loadConfig({
    INKCAST_DEVICES_FILE: writeDevicesFile([
      {
        renderer: "browser",
        id: "workbench",
        label: "Workbench Display",
        mac: "02:00:00:00:00:10",
        width: 1280,
        height: 720,
        hasTouch: true,
        hasViewDrawer: true,
        contrast: "high",
        views: ["Now Playing", "Calendar", "Touch Test"],
      },
    ]),
  })

  expect(config.browserDevices[0]).toMatchObject({
    contrast: "high",
    hasViewDrawer: true,
    views: ["Now Playing", "Calendar", "Touch Test"],
  })
})

test("keeps the local view drawer off by default", () => {
  const config = loadConfig({
    INKCAST_DEVICES_FILE: writeDevicesFile([
      {
        renderer: "browser",
        id: "workbench",
        label: "Workbench Display",
        mac: "02:00:00:00:00:10",
        width: 1280,
        height: 720,
      },
    ]),
  })

  expect(config.browserDevices[0]?.hasViewDrawer).toBe(
    false,
  )
  expect(config.browserDevices[0]?.views).toBeUndefined()
})
