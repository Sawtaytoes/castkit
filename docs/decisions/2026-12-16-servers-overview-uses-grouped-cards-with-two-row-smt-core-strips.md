# Servers overview uses grouped cards with two-row physical and SMT core strips

- **Status:** Accepted
- **Date:** 2026-12-16
- **Type:** Product behavior / View layout
- **Supersedes:** None
- **Superseded by:** In part (the focus view and the alerts presentation), [server alerts picture the overload](2026-12-31-server-alerts-picture-the-overload-and-details-fit-one-page.md)

## Decision

CastKit adds a `servers.v1` contract and a `servers` built-in view specification
that implements the **grouped-cards overview (Option A)** with two-row physical
and SMT core strips, a per-host focus view, and an active-only alerts
presentation for combined status dashboards.

1. **Grouped cards and compact rows (`presentation: "overview"`).**
   - An attention strip sits above the groups and lists every active `attention`
     and `watch` issue in severity order. When every reporting host is healthy,
     an all-clear notice replaces the strip.
   - Hosts render in their declared groups as a responsive card grid
     (`repeat(auto-fill, minmax(290px, 1fr))`), or as a compact table for groups
     of small nodes marked `presentation: "compact-row"`.
   - Selecting any host card, compact row, or alert opens the host's **focus
     view** in place, with a back button and a stable row of host switcher tabs
     so operators can move directly between key servers without returning to the
     overview.
2. **Physical cores and SMT threads.**
   - Every host card with per-thread utilization draws a **two-row thread
     strip**: one column per physical core, with the top row showing each core's
     primary thread and the bottom row showing its SMT sibling thread (in a
     distinct warm accent) when both threads carry work.
   - The summary beside the strip counts physical cores in use and cores with
     both threads busy (for example, `11 of 32 cores · 2 with both threads`).
   - Hosts without SMT draw a single row and state `no SMT`.
   - The focus view draws the same strip larger with row labels (`Thread A`,
     `Thread B`) and per-cell busy tooltips.
3. **Attention rules and editable thresholds.**
   - Default thresholds live in `@castkit/sdk/serverHealth` and are editable per
     view in CastKit's admin panel (never environment variables):
     - **CPU load (15-minute):** above `1.0` per physical core is `watch`; above
       `1.0` per logical thread is `attention`. Overall CPU percentage and core
       maps are shown for diagnosis, not as alert triggers.
     - **Storage pools and disks:** `90%` or more is `watch`; `95%` or more is
       `attention`.
     - **Memory:** service memory (excluding reclaimable filesystem cache such
       as ZFS ARC) at `85%` or more is `watch`; `95%` or more, or active swap
       usage, is `attention`.
     - **Pool health:** overdue scrub is `watch`; non-online pool or disk errors
       are `attention`.
     - **Temperature:** CPU at `85 °C` or more (or host-specific threshold) is
       `watch`, `90 °C` or more is `attention`; disk at `50 °C` is `watch`,
       `55 °C` is `attention`.
     - **System alerts:** warning alerts are `watch`; critical or error alerts
       are `attention`. Info alerts appear only on the focus view.
     - **Power supply and UPS:** recent throttling is `watch`; active
       under-voltage or UPS on battery is `attention`.
     - **Freshness:** machines that are off or asleep (`isOffline: true`) are
       never flagged. Reporting servers silent past `10` minutes are `watch` and
       past `30` minutes are `attention`. Every card and tile displays its
       reading age.
     - **Power draw:** shown for information only, never an alert by itself. An
       estimated draw always carries an `est.` label.
4. **Active-only dashboards (`presentation: "alerts"`).**
   - `isChannelActive` for `servers.v1` returns `true` only when at least one
     host has an `attention` issue (respecting the panel's configured
     thresholds).
   - On an active-only dashboard (`isActiveOnly: true`), the Servers panel stays
     hidden while all hosts are healthy or only at `watch`, and appears
     automatically when an `attention` issue is active, showing attention items
     first (and optional watch items below when room permits). Selecting an
     alert opens that host's focus view in place.

## Context

Operators monitoring mixed fleets — NAS hosts, compute servers, automation
instances, workstations, single-board computers, and network gear — need to see
immediately when a host requires attention without opening separate admin tools.
Three full-layout mockups were compared side by side:

- **Option A:** cards grouped by machine role, with a two-row thread strip per
  core and an in-place focus view.
- **Option B:** one flat table sorted by severity, with a segmented core-state
  bar and two pinned comparison panes.
- **Option C:** large status tiles grouped by physical location, with a
  split-square core grid on the focus page.

The owner compared all three mockups on December 15, 2026, and selected Option
A.

## Why

- **Grouped cards match how operators scan a mixed fleet.** Storage servers,
  automation hosts, desktops, and single-board computers expose different
  metrics; grouping lets each card keep consistent rows without wasting table
  columns on inapplicable fields.
- **A two-row strip separates physical cores from SMT contention at a glance.**
  A single total CPU percentage cannot distinguish 50% load spread across every
  core (little physical headroom left) from 50% load packed onto half the cores
  with both threads busy (half the physical cores still idle).
- **Attention-only activity keeps combined dashboards calm.** Surfacing only
  `attention` conditions on active-only views ensures routine metrics and info
  alerts never crowd out active jobs or media controls.

## Evidence

> "A is the way to go."

— owner, 2026-12-15, choosing Option A from the three served design previews
in a private chat.
