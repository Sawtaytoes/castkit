# Printer Status tests cover real panel shapes and fit helpers instead of every pixel cutoff

- **Status:** Accepted
- **Date:** 2026-12-10
- **Type:** Testing / maintenance
- **Supersedes:** in part — [Printer Status's four-plus layouts land and name the printers they hide](2026-11-22-printer-status-four-plus-layouts-land-and-name-the-printers-they-hide.md), only for the sentence "A test checks both sides of each cutoff" (line 68). All layout, folding, strip, dialog, and keyboard rules in that record stand.
- **Superseded by:** —
- **Related:** [Printer Status's four-plus layouts land and name the printers they hide](2026-11-22-printer-status-four-plus-layouts-land-and-name-the-printers-they-hide.md).

## Decision

Browser tests for Printer Status four-plus layouts (`printerStatusFourPlus.test.tsx`) exercise the real panel shapes (`narrow`, `tall`, `wide`, `ultrawide`, round, and representative compact/wide panels) rather than rendering pairs of synthetic viewports 1–2 px on either side of every CSS and JS breakpoint (`771/773`, `1111/1113`, `1195/1196`, `1212x671/672`, `732x883/884`, `613x482`, `662x632/902`). Pure layout math in `printerRowFit.test.ts` continues to check both sides of the fit-helper thresholds (`grid` height, stacked grid height, picture-beside width, tiny rows, and narrowest view).

## Context

PR #369 added thousands of lines of synthetic 1–2 px viewport-pair browser tests during extended review rounds. During the December 2026 cleanup (PR #393), those synthetic pixel-pair browser matrices were removed while keeping real panel coverage and the pure `printerRowFit.test.ts` boundary checks.

## Why

Testing real panel geometries in browser tests and pure fit math in unit tests catches layout regressions that people can actually see on displays without maintaining thousands of lines of fragile 1-pixel viewport-pair tests.

## Evidence

- PR #393 (`chore/gpt62-cleanup-printer-status-369`): all 4 viewport browser Vitest suites (890 tests each), Node Vitest (1,037 tests), and CI VRT pass with the trimmed panel set.
