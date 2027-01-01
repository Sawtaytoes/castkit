# An AI Usage mark can carry its logo's color

- **Status:** Accepted
- **Date:** 2026-12-31
- **Type:** Data contract
- **Supersedes:** None. It adds a field to
  [AI Usage marks and titles come from the producer](2026-11-22-ai-usage-marks-and-titles-come-from-the-producer.md).
- **Superseded by:** None

## Decision

`mark` in the `ai-usage.v1` contract has an optional `color` (`#RRGGBB`), read from the
producer's `brand.mark.color`. It is the color of the product's own logo. A view may draw
the mark in it. A mark with no `color` draws in the current color.

A color that does not fit the contract is dropped alone. The mark and the usage stay.

CastKit's own AI Usage view still draws every mark in the current color.

## Context

A plugin view draws the marks about 20 pixels wide. All of them were white, and two
products were hard to tell apart at a glance.

## Why

The producer already sends the mark, so its color comes from the same place. CastKit keeps
no table of product colors, for the same reason that it keeps no logos.

The producer's `brand.color` is its accent for bars. It is not always the color of the
logo, so this contract does not carry it.

## Evidence

The owner, 2026-12-31: "With icons this small, you need more indicators."

`packages/server/src/platform/sources/aiUsage.test.ts`: the color is passed on, and a bad
color is dropped without the mark.
