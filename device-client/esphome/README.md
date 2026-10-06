# CastKit device client — M5Paper (ESPHome touch ePaper)

The M5Paper is an ESP32 **touch ePaper** panel (960×540 @ 4.7", 16-level
grayscale IT8951E controller, GT911 capacitive touch). It joins a CastKit fleet
as an **image-mode (Inkcast) device** — the server renders + dithers its view to
a 16-level gray PNG — but it is self-contained (no Pi), pulls its render over **HTTP**,
and additionally reports **touch** and can **fast-update** a region locally.

Why it's different from the Pi receivers, and what "blurs the lines":

| | Pi-Zero receiver | **M5Paper** | Slatecast (browser) |
| --- | --- | --- | --- |
| Who renders | server | server | the device |
| Transport | MQTT image push | **HTTP pull (token URL)** | WebSocket |
| Touch | no | **yes (GT911)** | yes |
| Color | monochrome / spectra6 | **grayscale (16 levels, 4 bpp; 1-bit until 2026-09-17)** | full |
| Fast partial update | no | **yes (progress bar)** | n/a |

See the decision records:

- [`../../docs/decisions/2026-07-03-esphome-http-image-delivery.md`](../../docs/decisions/2026-07-03-esphome-http-image-delivery.md)
  — why ESPHome panels pull over HTTP via ephemeral single-use token URLs.
- [`../../docs/decisions/2026-07-08-m5paper-image-plus-touch-plus-fast-update.md`](../../docs/decisions/2026-07-08-m5paper-image-plus-touch-plus-fast-update.md)
  — the M5Paper's blended capabilities and why touch/URL ride the ESPHome API,
  not MQTT.

## Files

| File | Purpose |
| --- | --- |
| `m5paper.yaml` | The flashable ESPHome config (display + touch + API + HTTP image pull). |
| `secrets.yaml` | **Not in git** — wifi + API key. Create it locally (below). |

## How delivery works (the loop)

This is the concrete contract the CastKit server ships (`packages/server/src/app.ts`):

1. HA decides this panel should show a view and **mints a fresh render** by
   calling the server, token-gated:

   ```
   POST /api/devices/m5paper/render      (Authorization: Bearer <INKCAST_API_TOKEN>)
   → 200  { "token": "<hex>", "url": "<CASTKIT_PUBLIC_URL>/render/<token>.png" }
   ```

   The server renders → dithers to the panel's 16-gray palette → keeps the PNG **in
   memory only** under that unguessable single-use token (evicted after the panel
   fetches it, or by a TTL sweeper).
2. HA passes the returned `url` to this panel's ESPHome action:
   `esphome.m5paper_set_image(image_url: "<that url>")` — the action name
   `set_image` is defined in `m5paper.yaml`.
3. The panel re-points `online_image` at the URL, fetches
   `GET /render/<token>.png` (public, single-use), blits, and the ePaper holds the
   frame with zero power.

The panel carries **no** CastKit URL and no house logic — HA passes the URL and
owns all "which view / when / what a tap does" policy, consistent with
view-switching-via-ha-automations.

> **The token URL comes from `CASTKIT_PUBLIC_URL`.** The server builds `url` as
> `${CASTKIT_PUBLIC_URL}/render/<token>.png`. Here that's the LAN host
> `https://castkit.example.com` (internal cert), so the ESP32 fetches over https —
> `m5paper.yaml` sets `http_request: verify_ssl: false` to skip cert
> verification on-device.

## Components: what's mainline vs external

Only **`it8951e`** (ePaper controller) and **`m5paper`** (power latch) are external
— they're **vendored + patched in `./components/`** (upstream
`ilia-ae/m5paper_esphome` doesn't compile on current ESPHome; see
[`components/PATCHES.md`](components/PATCHES.md)). **`gt911`** (touch) and **`spi`**
are **mainline** ESPHome — do NOT pull them externally (that conflicts). Board
**`m5stack-grey`** + `psram:`; classic **ESP32** chip (not ESP32‑C6/S3).

> ⚠️ **External repos must expose components under `components/`.** The old
> `sebirdman/m5paper_esphome` repo stores them under `custom_components/`, which
> ESPHome can't find — that was the first "add" error. `external_components` here
> points at the local vendored `./components`.

## First-flash checklist

> ✅ **Status 2026-07-11: FLASHED, online, and painting.** Node `m5paper` is on
> WiFi (`<iot-ssid>` → `<panel-ip>`, mDNS `m5paper.local`), native API port
> 6053 + OTA 3232 open, and a pushed 540×960 image paints correctly. First flash
> was done with **esptool over USB (<flash-host> <COMx>)**, updates now go **OTA**.
> Full agent-driven procedure: [`RUNBOOK-agent-flash-and-push.md`](RUNBOOK-agent-flash-and-push.md).

ESPHome runs as its **own TrueNAS app** at `esphome.example.com` (container
`<esphome-container>`, config at `<esphome-config-dir>`)
— **not** a Home Assistant add-on. Deploy `m5paper.yaml` + `components/` there,
plus `api_encryption_key` in that app's `secrets.yaml`.

**Do NOT use the dashboard "Install → Plug into this computer" flow** — it is
broken by an upstream bug (below). Flash with esptool instead:

1. Compile on the container:
   `docker exec <esphome-container> sh -c "cd /config && esphome compile m5paper.yaml"`.
2. **First flash (blank board):** copy
   `.esphome/build/m5paper/.pioenvs/m5paper/firmware.factory.bin` to the machine the
   board is cabled to and flash it:
   `python -m esptool --chip esp32 --port <COMx> --baud 460800 write_flash --flash_size detect 0x0 firmware.factory.bin`.
   → *Hash of data verified.* (See the runbook for the exact copy/verify steps.)
3. **Updates:** OTA, no cable —
   `docker exec <esphome-container> sh -c "cd /config && esphome upload m5paper.yaml --device <panel-ip>"`.
   ⚠️ OTA reboots the board, which re-runs `on_boot`’s `it8951e.clear` → the panel
   blanks until an image is pushed again.
4. **Adopt in Home Assistant** (optional). The ESPHome integration auto-discovers
   the node; the encryption key is the `api_encryption_key` secret. You get the
   button entities and the `set_image` action. (You can also drive `set_image`
   directly with `aioesphomeapi` — see the runbook — no HA needed.)

> ⚠️ **`Chip mismatch: ... device expects esp32c6` is an upstream dashboard bug —
> flash with esptool/OTA, don't fight it.** The compiled build and this YAML are
> classic ESP32 (`-DUSE_ESP32_VARIANT_ESP32`, `esp_platform: ESP32`; esptool reads
> the silicon as **ESP32‑D0WDQ6‑V3, 16 MB**). Only the browser installer's manifest
> `chipFamily` is wrong — it comes from a defaulted `ESP32‑C6‑DevKitM‑1` device
> record, independent of the compiled variant. Editing the YAML, renaming, and
> Ctrl+F5 all fail. Same class as
> [esphome/dashboard #776](https://github.com/esphome/dashboard/issues/776); no new
> report needed. **esptool `write_flash --chip esp32` (first flash) and `esphome
> upload` OTA (updates) both bypass the manifest entirely** and are the sanctioned
> path here. ("Change board → ESP32" in the Device Builder UI may also clear it, but
> the esptool/OTA route is what's verified working.)

### After flashing
- **Confirm orientation.** If the first pushed render is sideways or upside down,
  change **`rotation`** on the `it8951e` display in `m5paper.yaml`
  (`0` / `90` / `180` / `270`) and re-flash — rotate on the *device*, never
  server-side, so the render stays 1:1 (the server's `rotation` knob is for a
  different job and would double up).
- **Touch is disabled by default in this config.** ESPHome 2026.3.0+ regressed
  the GT911 reset to drive the interrupt pin as an output, which fails on the
  M5Paper's input-only GPIO36 (esphome/esphome#14953). The `touchscreen:` block
  is left commented so the panel flashes cleanly; re-enable it once the base
  works and the GPIO36 handling is confirmed on your ESPHome version.
- **Confirm geometry matches the CastKit device entry.** `m5paper.yaml` targets
  540×960 portrait to match the `m5paper` entry (width 540 × height 960) in the
  gitignored `inkcast.config.json` (copy from `inkcast.config.example.json`). If
  you mount it landscape, flip **both** the CastKit entry (`width`/`height`) and
  the display `rotation` together.
- **Validated on:** ESPHome 2026.6.5 — `esphome compile m5paper.yaml` →
  "Successfully created ESP32 image / SUCCESS" (display + image + buttons; touch
  commented).

## Buttons & touch

The three edge buttons (`Button: Left/Center/Right`, GPIO39/38/37) surface as
ESPHome **binary sensors** — wire them in HA automations to do whatever you want
(skip/pause via Music Assistant, cycle the CastKit view, wake the panel).

**Touch is commented out** for now (the GT911/GPIO36 regression above). When you
re-enable the `touchscreen:` block, taps publish `(x, y)` to a text sensor HA can
act on; add touch-zone binary_sensors for fixed hit targets.

## Battery — the only panel in the fleet with one

The M5Paper carries a cell; every other display in the house runs on USB or PoE.
The node publishes three things as of 2026-09-13:

| Entity | Source | Note |
| --- | --- | --- |
| `Battery voltage` | `adc` on GPIO35, `multiply: 2.0` for the on-board divider | The honest reading. Sampled every 5 minutes, **published every 25**. |
| `Battery` | template, linear 3.20 V–4.20 V | Crude on purpose. A real LiPo curve is not linear. Published every 5 minutes, but it can only move when the voltage does. |
| `On battery` | template, below 3.95 V, clearing above 4.05 V | ⚠️ **Inferred, not measured** — no VBUS sense line is exposed. It means "the cell has carried the panel for a while", not "the power just went out". |

They also go out as one retained JSON payload on `castkit/m5paper/battery`, so
CastKit can republish them as Home Assistant entities on the display it already
owns (the node runs `discovery: false`).

⚠️ **Calibrate on the first flash.** Put a meter across the cell, compare it
against `Battery voltage`, and adjust the `multiply:` filter before anyone
trusts the percentage. The nominal 1:1 divider ratio is a datasheet figure, not
a measurement of this unit, and the ESP32's ADC is non-linear near the rails.

### First reading, 2026-09-14

The panel was flashed over the air and reported:

| Value | Reading |
| --- | --- |
| `Battery voltage` | 4.29 V |
| `Battery` | 100 % |
| `On battery` | off |
| Retained MQTT payload | `{"volts":4.288,"percent":100,"isOnBattery":false}` |

The voltage arrived **10 minutes** after the boot, not immediately. The median
filter waits for its third sample and a sample is 300 s apart.

**The publish cadence is 25 minutes, not 5.** Measured over 90 minutes: the
voltage was published at 01:25:47, 01:50:47 and 02:15:47, exactly 25 minutes
apart. `update_interval: 300s` is how often the ADC is *sampled*; the median
filter then emits every fifth sample, so 5 x 300 s = 1500 s between published
values. The percentage is published every 5 minutes but reads the held voltage,
so it steps in 25-minute jumps and looks stuck in between. That is correct
behavior, not a fault.

⚠️ **4.29 V is above the 4.20 V the percentage map calls full**, so the
percentage pins at 100 and tells you nothing yet. Two explanations fit, and this
reading cannot separate them:

1. The divider ratio is off, so every voltage reads about 0.09 V high.
2. GPIO35 sees the charge rail while the panel is plugged in, not the cell.

It was the first of the two. Watched for another 90 minutes, the voltage fell
and then **flattened**, which is a cell relaxing after a charge, not a panel
draining:

| Time | Voltage | Percent |
| --- | --- | --- |
| 00:56 | 4.29 V | 100 % |
| 01:10 | 4.19 V | 99 % |
| 01:25 | 4.17 V | 97 % |
| 01:50 | 4.13 V | 93 % |
| 02:15 | 4.14 V | 94 % |

**The resting voltage of this panel, plugged in and full, is 4.13-4.14 V.**

### Why the `On battery` threshold moved

That measurement broke the first version of `is_on_battery`, which fired below
**4.10 V** on the assumption that a charger holds the cell at its ceiling. It
does not. The charger stops at full and lets the cell rest 0.03 V above that
threshold — and a resting voltage falls as a cell ages, so the test was going to
read "on battery" on a panel that has never been unplugged.

A false `true` is expensive. CastKit drops a display one repaint grade on it and
eventually marks the glass.

The test now fires below **3.95 V** and clears above **4.05 V**, so it cannot
chatter at the boundary and sits far below any resting voltage. ⚠️ **It no
longer pretends to detect a power cut.** The firmware never sleeps, so an
unplugged panel takes a few hours to reach 3.95 V. What the field now means is
"the cell has been carrying this panel for a while", which is the question the
repaint rule actually needs answered.

There is no better signal available. The vendored `m5paper` component drives two
output latch pins and exposes no VBUS input, so no threshold and no lambda can
tell a full-but-unplugged panel from a plugged-in one. Replace this the day a
real sense line is wired.

⚠️ **This firmware never sleeps.** The `m5paper:` power latch holds the main
rail on so the panel stays awake on battery. That is the worst case for battery
life, and it is deliberate — the panel has always been plugged in. A genuinely
battery-powered install wants deep sleep between pulls, which is a separate
change to make before unplugging one for good.

## Fast-update progress bar (experimental)

The IT8951E can partial-refresh a strip much faster than a full flash, so a
now-playing progress bar can be drawn **locally** each second without re-pushing
the whole card. The lambda + the HA `media_position` / `media_duration` sensors
are included but **commented out** in `m5paper.yaml` — enable them only after
confirming the external component exposes a partial/fast refresh (a full flash
every second would strobe and wear the panel). This is the capability that lets a
black-and-white ePaper panel behave a little like a live display.

Watchy bottom-left: short presses select the local clock; hold for two seconds
to request an immediate Wi-Fi synchronization. Short view presses stay offline
on battery, including a wake from deep sleep. Scheduled checks remain unchanged.

Watchy top-left Back returns to the configured clock and requests immediate sync,
including a wake from sleep and when retry backoff is pending. An installation may
set `battery_sync_minutes: '2'` with `active_timer_sync_minutes: '1'` for slower idle
scan checks and one-minute active-timer updates. Calendar-only profiles keep their
own longer interval. Clock, agenda and Points render cached data locally.
