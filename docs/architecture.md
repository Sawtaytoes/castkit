# CastKit architecture: image displays over MQTT

This page covers the Raspberry Pi receivers, which take a finished PNG over MQTT
(`delivery: pushed-frames`). Other displays use other transports: a `live-browser` display
loads `/d/<device-id>` and renders over one WebSocket, the M5Paper pulls its frame over
HTTP, and the WT32-SC01 takes frames over the ESPHome native API. See
[display properties](display-properties.md#delivery--who-draws-the-pixels). Topics below
use the default `MQTT_BASE_TOPIC`, `inkcast`.

For a Pi receiver, everything is **MQTT pub/sub through one broker** — no actor opens a
direct connection to another. Three roles:

- **Home Assistant** — the brain. Pushes each display's view data, drives the View
  select / Refresh / config knobs, and auto-creates the entities it's told about.
- **CastKit server (container)** — renders pixels and **owns the device list**
  (each device's geometry + color mode). At boot it publishes the retained HA
  MQTT-discovery configs; that publish is what makes the entities appear in HA.
- **Device (Pi receiver)** — a dumb sink: subscribes to one image topic, decodes the
  PNG, draws it.

```mermaid
flowchart TB
  BROKER{{"MQTT broker"}}

  subgraph HA["Home Assistant — the brain"]
    direction TB
    A1["Pushes view data:<br/>inkcast/&lt;id&gt;/{now_playing,weather,agenda}/set"]
    A2["Drives View / Refresh / config knobs:<br/>inkcast/&lt;id&gt;/{view,refresh,dither,…}/set"]
    A3["Auto-creates entities from discovery"]
  end

  subgraph SRV["CastKit server — container (renders pixels)"]
    direction TB
    S1["Owns device list: id, width, height, colorMode"]
    S2["render → dither → size → PNG"]
    S3["Publishes retained HA discovery:<br/>homeassistant/&lt;component&gt;/inkcast/&lt;id&gt;_&lt;entity&gt;/config"]
  end

  subgraph DEV["Pi receiver — dumb sink"]
    direction TB
    D1["Subscribes inkcast/&lt;id&gt;/image (retained PNG)"]
    D2["decode → set_image → show"]
  end

  HA <-->|MQTT| BROKER
  SRV <-->|"finished PNG → inkcast/&lt;id&gt;/image (retained)"| BROKER
  BROKER <-->|"retained PNG"| DEV
  DEV -->|"availability (Last-Will)"| BROKER

  classDef service  fill:#dbe8f6,stroke:#3c6e9f,color:#1a1a1a
  classDef device   fill:#e6dcf3,stroke:#6b4c9a,color:#1a1a1a
  classDef external fill:#e8e8e8,stroke:#6b6b6b,color:#1a1a1a
  class S1,S2,S3 service
  class D1,D2 device
  class A1,A2,A3,BROKER external
```

Blue is CastKit, purple is the display, and gray is a third-party system.

## Two things MQTT gives us that make this work

- **Retained messages.** The broker keeps the last message on a topic and replays it to
  any new subscriber. That's why a rebooted Pi instantly redraws (the PNG on
  `inkcast/<id>/image` is retained), and why *stale* retained configs show up as ghost HA
  entities until explicitly cleared with an empty retained payload.
- **Wildcards (subscribe side).** `+` matches one topic level, `#` matches the rest — so a
  process can watch `inkcast/+/image` or `inkcast/<id>/#` without knowing every topic
  ahead of time.

## Alternative considered: device self-registration (not adopted)

Instead of CastKit holding the device list, each device could **announce itself** with a
retained "birth" message carrying its geometry, and CastKit would discover the fleet by
subscribing with a wildcard:

```mermaid
flowchart TB
  BROKER{{"MQTT broker"}}
  DEV["Device"] -->|"retained birth:<br/>inkcast/&lt;id&gt;/register = {width,height,colorMode,mac}"| BROKER
  BROKER -->|"replays all retained births<br/>(even ones sent while server was down)"| SRV["CastKit server<br/>subscribes inkcast/+/register"]
  SRV -->|"build render-registry + publish HA discovery"| BROKER

  classDef service  fill:#dbe8f6,stroke:#3c6e9f,color:#1a1a1a
  classDef device   fill:#e6dcf3,stroke:#6b4c9a,color:#1a1a1a
  classDef external fill:#e8e8e8,stroke:#6b6b6b,color:#1a1a1a
  class SRV service
  class DEV device
  class BROKER external
```

This answers "how would CastKit know to look for them?" — a device's retained `register`
message persists on the broker, so a server that (re)connects later still receives every
device's registration the moment it subscribes to `inkcast/+/register`.

| | Central config (today) | Device self-registration |
| --- | --- | --- |
| Device firmware | truly dumb (one image topic) | must publish its own geometry (heavier) |
| Add/remove a display | edit config file + restart | plug in / clear its retained `register` |
| Source of truth for geometry | one reviewable file | the device itself |
| Rogue/duplicate devices | impossible (server-owned) | must validate incoming registrations |
| Dead-device cleanup | delete a config line | clear a retained topic (same ghost risk) |
| ESPHome dumb-fetcher fit | good | poor (can't self-register richly) |

**Verdict:** for a small, stable home fleet and the dumb-sink/ESPHome direction, central
config is simpler and keeps the device dumb. Self-registration is the idiomatic MQTT answer
for large or plug-and-play fleets. Kept central config; revisit if the fleet grows.
