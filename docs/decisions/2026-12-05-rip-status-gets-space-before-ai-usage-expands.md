# Rip status gets space before AI Usage expands

- **Status:** Accepted
- **Date:** 2026-12-05
- **Type:** Layout
- **Supersedes:** None
- **Superseded by:** None

## Decision

Measure the room Rip Deck needs for active jobs in adaptive compositions. By
default, give those jobs readable space before expanding AI Usage, following the
[combined kiosk priorities](2026-10-01-combined-kiosks-share-space-by-nested-priority.md).
Preserve the bay number, title, phase, and percentage in compact rows. Use
additional columns when the available height is low and each column has enough
width. Show current jobs before recent outcomes or longer tower notices. Keep
additional rows and notices reachable by scrolling.

## Context

Two active rips could be present in the page while a fixed row height pushed
the second rip past the bottom of its panel. Rotating a phone could leave even
less room for the jobs.

## Why

The composition can reserve room for active work once it knows how much space
its status rows need. Compact rows let a short panel keep progress and phase
visible while the companion panels share the remaining space.

## Evidence

The report showed the second rip clipped in portrait and landscape and confirmed
that rips have higher priority than AI Usage. The
[rotation regression](../../e2e/ripStatusFit.spec.ts) reproduces both viewport
shapes in a composed browser view with fixture data.
