# GPU work draws one line per task

- **Status:** Accepted
- **Date:** 2026-12-31
- **Type:** Product behavior / View layout
- **Supersedes:** None
- **Superseded by:** None

## Decision

The `gpu-work` view reads the same `servers.v1` channel as the Servers view, from
each host's `gpuWork`.

1. **One line is one task.** All GPUs that work on a task stand on its line.
2. **A run is one job.** GPUs in the same run work together: their boxes touch,
   and a link joins them. Separate runs stand apart. More than six separate jobs
   continue on a second row of the same line.
3. **A box is filled as far as its GPU is busy.**
4. **Idle GPUs are only counted** ("6 of 7 in use"). Without a task, or with a
   reading older than 10 minutes, an active-only dashboard hides the panel.

## Context

The owner wants to see what the GPUs work on and how they are grouped. A first
design drew one small box per GPU. They asked for three lines, one for each task,
with links between the GPUs that are linked, apart from "the ones that are doing
separate 1-GPU jobs".

## Why

The question is what the GPUs do, so the task is the line. A link is visible from
farther away than a label that says how many GPUs work together.

## Evidence

The owner said: "Just what are they working on and how are they grouped? If idle,
they don't need to show." Then: "knocked it down to 3 lines. Combined the GPUs on
the same task, but showed links between the ones that are linked." Source: a private chat (its ID is kept in the private project notes).
