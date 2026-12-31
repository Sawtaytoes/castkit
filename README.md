# CastKit

**[Set up CastKit with Docker →](docs/setup.md)**

CastKit is a self-hostable home display platform. One server drives image and browser
displays over MQTT, while Home Assistant supplies view data, selects active views, and
executes device commands.

A display's [`delivery`](docs/display-properties.md#delivery--who-draws-the-pixels) property
decides who draws the pixels:

- **`live-browser`**: a kiosk browser loads `/d/<device-id>`, and a small Preact client
  renders the view live over one WebSocket.
- **`pushed-frames`** and **`pulled-frames`**: the server renders and dithers a finished frame
  for the panel. The server pushes the frame over MQTT or the ESPHome native API, or it
  publishes a single-use render URL that the panel fetches over HTTP.

## Run with Docker

Complete [the setup guide](docs/setup.md) before you start the server. A useful installation
needs an MQTT broker and a device configuration file.

```sh
docker run --rm --env-file .env -p 8788:8788 \
  -v "$PWD/inkcast.config.json:/config/devices.json:ro" \
  -e INKCAST_DEVICES_FILE=/config/devices.json \
  ghcr.io/sawtaytoes/castkit:latest
```

## Run from source

```sh
npm install --global --force --allow-scripts=pnpm pnpm@12.9.1
pnpm install
pnpm playwright install chromium
pnpm build
pnpm start:prod
```

Use `pnpm dev` for the browser preview and `pnpm dev:server` for the
server during development.

## Documentation

**Start here**

- [Setup and configuration](docs/setup.md) — what to install and what to put in `.env`
- [Add a display](docs/adding-a-device.md) — registering a panel and giving it its properties
- [Architecture](docs/architecture.md) — how the pieces fit together

**The display model**

- [Display targets: viewing context, purpose, and presentation](docs/display-targets.md) —
  physical size/PPI, viewing distance, four starting profiles, purpose and interruption
  orders, and a target record template; design guidance with implementation boundaries.

- [Display properties, and what each one changes](docs/display-properties.md) —
  the reference. A display is a **panel model** plus an **installation**, and
  every property states what it changes. Read this before adding a panel kind,
  designing a view, or deciding what a view is allowed to print.
- [Remote browser displays and app-owned JSON manifests](docs/remote-display.md) —
  the `live-browser` and remote-framebuffer paths
- [One view vocabulary — the unification plan](docs/2026-09-12-unify-one-view-vocabulary-plan.md) —
  what is built, what is not, and the order of the remaining work

**The views**

- [AI Usage](docs/ai-usage-view.md) — remaining subscription quota per AI
  provider, on an `ai-usage.v1` channel
- [Tally Marks](docs/kids-points-view.md) — each child's points today and the
  card they just scanned, on a `kids-points.v1` channel
- [Printer Status](docs/printer-status-view.md) — the 3D prints running right
  now, with Pause, Resume and Stop
- [AMS Filaments](docs/ams-filaments-view.md) — public read-only fleet cards or
  spacious spool rows, with reported temperatures, humidity and K values
- [Cutter Status](docs/cutter-status-view.md) — a vinyl or paper cutter on a
  Cuttero server: its connection, the job it is cutting with an estimated
  finish and its cut lines, and its recent jobs
- [Music Player](docs/music-player-view.md) — a compact Music Assistant
  controller for a small desk display: the player beside its queue, a
  waveform seek bar, synced lyrics, and speaker sync
- [Filament Spool Scale](docs/filament-spool-scale-view.md) — the spool on the
  scale, its one-tap weight save, every AMS slot, and a three-tap assign
- [Scoreboard](docs/scoreboard-view.md) — the score of a game that people play
  now, with the order of a race and notices, on a `scoreboard.v1` channel

**Reference**

- [Decision records](docs/decisions/README.md) — why things are the way they
  are. Read the relevant one before proposing a change; a settled decision
  outranks a fresh instinct.
- [Future work](docs/future-work.md)

⚠️ CastKit carries **no household inventory**. The property model lives here;
which panels a given deployment owns lives with that deployment.

CastKit is available under the [MIT License](LICENSE).
