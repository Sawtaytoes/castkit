# Server alerts picture the overload, and one server's details fit one page

- **Status:** Accepted
- **Date:** 2026-12-31
- **Type:** Product behavior / View layout
- **Supersedes:** In [the servers overview](2026-12-16-servers-overview-uses-grouped-cards-with-two-row-smt-core-strips.md), the focus view (the last item of section 1 and of section 2) and the list-only alerts presentation (section 4)
- **Superseded by:** None

## Decision

1. **The alerts presentation draws an overloaded CPU.** It shows how many tasks
   want to run, how many the CPUs can run at once, and the load of the last
   hours against that limit. A wide panel also draws each CPU. A narrow panel
   draws one bar for each CPU. Every other issue is one line of text.
2. **Each CPU chip stands alone.** `cpu.packages` names the chips of a server
   with their own core count, busy percentage, temperature, and memory. A server
   that names no chips is drawn as one CPU.
3. **A block is filled as far as its thread is busy.** The physical core and its
   second thread have different colors. Opacity never carries the load.
4. **One server's details fit the display without scrolling.** Details take the
   whole composition. One drawing unit scales text, blocks, and graphs together,
   so an ultrawide display has no tiny text beside huge bars. Only a display
   narrower than 700 pixels stacks the sections and scrolls.
5. **Details offer only the servers that have a problem.** The overview is where
   a person opens any other server. Five names stand in the row; the last button
   goes to the next five.
6. **A panel can name the height it needs.** `contentHeight` and
   `wideContentHeight` (from 760 pixels) in a panel's settings give a
   composition the height of a panel it cannot measure, such as a plugin's. The
   layout gives each of these panels its own height and never space it cannot use.
   All of these heights, and the text under a printer camera, grow up to twice
   their size on a display larger than 1024 × 600.

## Context

The owner said that the alert list "looks like junk", that the details page had
too many tabs, and that it must not scroll. They asked for the overload on the
first page, for both CPUs with both temperatures, and for memory per CPU, because
memory is attached to one chip. They compared three designs, chose the graph and
task count of one with the CPU blocks of another, and asked for blocks that fill
instead of fading.

## Why

An alert that only names a problem sends the person to another page. The count
against the limit says how bad it is, the graph says since when, and the two CPUs
say where. A fixed display cannot be scrolled from across a desk, so a page that
does not fit hides its content.

## Evidence

The owner chose between three designs and then approved the mock-ups of the first
page, the details, and the ultrawide details: "Great! YES!". Source: a private chat (its ID is kept in the private project notes).

![Alerts on a desk display](../previews/2026-12-31-server-alerts-overloaded.png)

![Details of one server](../previews/2026-12-31-server-details.png)
