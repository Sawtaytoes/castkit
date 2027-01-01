# A person dismisses a full pool until it gets worse

- **Status:** Accepted
- **Date:** 2026-12-31
- **Type:** Product behavior
- **Supersedes:** None. It adds to [the servers overview](2026-12-16-servers-overview-uses-grouped-cards-with-two-row-smt-core-strips.md)
- **Superseded by:** None

## Decision

A pool or disk capacity issue has a **Got it** button on a display that can
control the view.

1. CastKit saves the whole percent the pool had. The issue stays away, on every
   display that shows the same channel, until that whole percent rises.
2. When the pool falls two points or more below the saved percent, CastKit
   forgets the answer, so a pool that empties and fills again reports again.
   A missing reading is not a recovery.
3. Only capacity can be dismissed. Disk faults, heat, overload, and a server that
   stopped reporting cannot.
4. CastKit keeps the answer itself, in a file beside its platform file. The
   source never receives the action, and the saved view does not change.

## Context

The owner wants to know that a pool is 90% full, "but not permanently", because
more space is not available soon. A higher threshold would also hide the next
pool, and a timer would bring the same message back with no news in it.

## Why

The value itself is the only thing that says whether there is news. Tying the
answer to it keeps the alert useful without a timer or a second threshold.

## Evidence

The owner said: "something I wanna know, but not permanently. I can't fix that." Source: a private chat (its ID is kept in the private project notes).
