import { z } from "zod"

const pageOpenSchema = z.object({
  path: z.string().min(1).max(500),
  count: z.number().int().positive(),
  lastOpenedAt: z.number().nonnegative(),
})

/** How often a page was opened from the settings window on this computer. */
export type PageOpen = z.infer<typeof pageOpenSchema>

const longestHistory = 50

/** The most opened first; the more recent one breaks a tie. */
export const sortPageOpens = (pageOpens: PageOpen[]) =>
  pageOpens.toSorted(
    (first, second) =>
      second.count - first.count ||
      second.lastOpenedAt - first.lastOpenedAt,
  )

/** Read the saved history, skipping a repeated entry and one that does not validate. */
export const readSavedPageOpens = (
  raw: unknown,
): PageOpen[] =>
  Array.isArray(raw)
    ? raw
        .map((entry) => pageOpenSchema.safeParse(entry))
        .filter((result) => result.success)
        .map((result) => result.data)
        .filter(
          (entry, index, entries) =>
            entries.findIndex(
              ({ path }) => path === entry.path,
            ) === index,
        )
        .slice(0, longestHistory)
    : []

/** Count one more opening of a page, and forget the page unused for longest. */
export const recordPageOpen = ({
  pageOpens,
  path,
  openedAt,
}: {
  pageOpens: PageOpen[]
  path: string
  openedAt: number
}): PageOpen[] => {
  const previous = pageOpens.find(
    (entry) => entry.path === path,
  )
  return [
    {
      path,
      count: (previous?.count ?? 0) + 1,
      lastOpenedAt: openedAt,
    },
    ...pageOpens
      .filter((entry) => entry.path !== path)
      .toSorted(
        (first, second) =>
          second.lastOpenedAt - first.lastOpenedAt,
      ),
  ].slice(0, longestHistory)
}

/**
 * The history with every window the app keeps. A page with a window is one the
 * person chose for this computer, even when it was opened before openings
 * were counted.
 */
export const includeWindowPages = ({
  pageOpens,
  windowPaths,
}: {
  pageOpens: PageOpen[]
  windowPaths: string[]
}): PageOpen[] => {
  const countedPaths = new Set(
    pageOpens.map((entry) => entry.path),
  )
  return sortPageOpens([
    ...pageOpens,
    ...[...new Set(windowPaths)]
      .filter((path) => !countedPaths.has(path))
      .map((path) => ({ path, count: 1, lastOpenedAt: 0 })),
  ])
}
