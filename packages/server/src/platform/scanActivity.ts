import type {
  ChannelSnapshot,
  ContractData,
  ViewDefinition,
} from "@castkit/sdk/contracts"
import {
  getScanWindow,
  readScanSeconds,
} from "@castkit/sdk/kidsPointsScan"
import { getActiveScoreboard } from "@castkit/sdk/scoreboard"
import {
  getServerFreshnessDeadlines,
  readServerThresholds,
} from "@castkit/sdk/serverHealth"
import { getTemporaryViewSeconds } from "@castkit/shared/panels/repaint"

const MAX_TIMEOUT_MS = 2_147_483_647

/** Rebuild live snapshots at a scan's expiry even when the broker goes quiet. */
export const createScanActivity = ({
  getViews,
  onExpire,
  now = Date.now,
}: {
  getViews: () => ViewDefinition[]
  onExpire: () => void
  now?: () => number
}) => {
  const timers = new Map<
    string,
    Set<ReturnType<typeof setTimeout>>
  >()
  const clear = (id: string) => {
    timers.get(id)?.forEach(clearTimeout)
    timers.delete(id)
  }
  const scheduleDeadlines = ({
    id,
    deadlines,
  }: {
    id: string
    deadlines: Iterable<number>
  }) => {
    const scheduled = new Set<
      ReturnType<typeof setTimeout>
    >()
    const arm = (
      deadline: number,
      initialRemainingMs: number,
    ) => {
      const delayMs = Math.min(
        MAX_TIMEOUT_MS,
        Math.max(1, Math.ceil(initialRemainingMs)),
      )
      const timer = setTimeout(() => {
        scheduled.delete(timer)
        const remainingMs = deadline - now()
        if (remainingMs > 0) {
          arm(deadline, remainingMs)
          return
        }
        if (scheduled.size === 0) timers.delete(id)
        onExpire()
      }, delayMs)
      timer.unref?.()
      scheduled.add(timer)
    }
    Array.from(deadlines).forEach((deadline) => {
      if (!Number.isFinite(deadline)) return
      const remainingMs = deadline - now()
      if (remainingMs > 0) arm(deadline, remainingMs)
    })
    if (scheduled.size > 0) timers.set(id, scheduled)
  }
  const observe = (snapshot: ChannelSnapshot) => {
    if (snapshot.type === "servers.v1") {
      clear(snapshot.id)
      const data = snapshot.data as
        | ContractData["servers.v1"]
        | null
      if (!data?.hosts?.length) return
      const currentMs = now()
      const boundaries = new Set(
        getViews()
          .flatMap((view) =>
            view.panels.flatMap((panel) =>
              Object.values(panel.bindings).includes(
                snapshot.id,
              )
                ? getServerFreshnessDeadlines({
                    data,
                    thresholds: readServerThresholds(
                      panel.settings,
                    ),
                  })
                : [],
            ),
          )
          .filter(
            (atMs) =>
              Number.isFinite(atMs) && atMs > currentMs,
          ),
      )
      scheduleDeadlines({
        id: snapshot.id,
        deadlines: boundaries,
      })
      return
    }
    if (snapshot.type === "scoreboard.v1") {
      clear(snapshot.id)
      const game = getActiveScoreboard({
        data: snapshot.data as
          | ContractData["scoreboard.v1"]
          | null,
        now: now(),
      })
      scheduleDeadlines({
        id: snapshot.id,
        deadlines: game ? [game.expiresAtMs] : [],
      })
      return
    }
    if (snapshot.type === "entities.v1") {
      clear(snapshot.id)
      const data = snapshot.data as
        | ContractData["entities.v1"]
        | null
      const scheduled = new Set<
        ReturnType<typeof setTimeout>
      >()
      const deadlines = new Set(
        data?.entities
          .filter(
            (entity) =>
              entity.domain === "timer" &&
              (entity.state === "active" ||
                entity.state === "canceling"),
          )
          .map((entity) =>
            Date.parse(
              String(
                entity.state === "canceling"
                  ? entity.attributes.cancels_at
                  : entity.attributes.finishes_at,
              ),
            ),
          )
          .filter(
            (deadline) =>
              Number.isFinite(deadline) && deadline > now(),
          ) ?? [],
      )
      deadlines.forEach((deadline) => {
        const timer = setTimeout(
          () => {
            scheduled.delete(timer)
            if (scheduled.size === 0)
              timers.delete(snapshot.id)
            onExpire()
          },
          Math.min(2_147_483_647, deadline - now()),
        )
        timer.unref?.()
        scheduled.add(timer)
      })
      if (scheduled.size) timers.set(snapshot.id, scheduled)
      return
    }
    if (snapshot.type !== "kids-points.v1") return
    clear(snapshot.id)
    const data = snapshot.data as
      | ContractData["kids-points.v1"]
      | null
    const scan = data?.lastScan
    if (
      !scan ||
      !data?.kids.some((kid) => kid.id === scan.kidId)
    )
      return
    const countdownBoundaries = data.kids.flatMap((kid) => {
      const task = kid.activeTask
      return task?.isCountdown && task.goalMinutes
        ? [task.startedAtMs + task.goalMinutes * 60_000]
        : []
    })
    const boundaries = new Set(
      getViews()
        .flatMap((view) =>
          view.panels.flatMap((panel) => {
            if (
              !Object.values(panel.bindings).includes(
                snapshot.id,
              )
            )
              return []
            const requestedSeconds = readScanSeconds(
              panel.settings,
            )
            // Slow panels retain the same ten-repaint minimum as the view.
            const durations = new Set([
              requestedSeconds,
              getTemporaryViewSeconds({
                repaint: "slow",
                requestedSeconds,
              }) ?? requestedSeconds,
            ])
            return Array.from(durations).flatMap(
              (scanSeconds) => {
                const window = getScanWindow({
                  lastScan: scan,
                  scanSeconds,
                })
                return window
                  ? [window.startsAtMs, window.expiresAtMs]
                  : []
              },
            )
          }),
        )
        .concat(countdownBoundaries)
        .filter((atMs) => atMs > now()),
    )
    const scheduled = new Set<
      ReturnType<typeof setTimeout>
    >()
    for (const atMs of boundaries) {
      const timer = setTimeout(() => {
        scheduled.delete(timer)
        if (scheduled.size === 0) timers.delete(snapshot.id)
        onExpire()
      }, atMs - now())
      timer.unref?.()
      scheduled.add(timer)
    }
    if (scheduled.size > 0)
      timers.set(snapshot.id, scheduled)
  }
  const dispose = () =>
    Array.from(timers.keys()).forEach(clear)
  return {
    observe,
    dispose,
    refresh: (snapshots: ChannelSnapshot[]) => {
      dispose()
      snapshots.forEach(observe)
    },
  }
}
