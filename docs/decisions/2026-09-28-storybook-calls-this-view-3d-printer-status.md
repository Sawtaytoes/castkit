# Storybook calls this view 3D Printer Status

- **Status:** Accepted
- **Date:** 2026-09-28
- **Type:** Storybook naming
- **Supersedes:** —
- **Superseded by:** —

## Decision

The browser Storybook title is `Views/3D Printer Status`. The product view and
Home Assistant option keep the name `Printer Status`.

## Context

The Storybook title `Views/Printer Status` could describe a paper printer. This
view is specific to 3D printers.

## Why

The Storybook name must identify the printer type. The panel and Home Assistant
names remain stable because their use is clear in that context.

## Evidence

Owner, in a private chat (its ID is kept in the private project notes), 2026-09-28:

> Also, in Storybook, that should be "3D Printer Status", not just "Printer"
> status which implies paper printer.

## Recovery

This record and the rename were made on 2026-09-28 on the branch
`feat/printer-camera-print-preview-layout`. The owner rejected that branch's camera
change, so its pull request (#104) closed unmerged, and the four-plus layouts were rebuilt
on `master` in #369 without the rename. The rename landed on 2026-12-07, when a review of
old unmerged branches found it on no default branch. `AllScreens` now links to the new
story id, `views-3d-printer-status`.
