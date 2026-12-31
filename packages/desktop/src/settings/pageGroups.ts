import type { CastkitPage } from "../castkitTargets.ts"

/** One row of the page list. */
export type PageEntry = {
  page: CastkitPage
  /** What the row says under the name. */
  detail: string
}

/** A heading in the page list and the rows under it. */
export type PageGroup = {
  key: string
  heading: string
  entries: PageEntry[]
}

const namedViewsShown = 3
const openedPagesShown = 6

/** The shorter side of the smallest display a desktop window stands in for, in pixels. */
const smallestDesktopSide = 480

/**
 * Whether every display a page is made for is far smaller than a desktop
 * monitor, such as a watch or a small panel. A page with no known display
 * is not one: nothing says it is small.
 */
const getIsMadeForSmallDisplays = ({
  displaySizes,
}: CastkitPage) =>
  displaySizes.length > 0 &&
  displaySizes.every(
    ({ width, height }) =>
      Math.min(width, height) < smallestDesktopSide,
  )

/** "Overview", "Overview and Lights", "Overview, Lights, and Fans". */
const joinNames = (names: string[]) =>
  names.length <= 2
    ? names.join(" and ")
    : `${names.slice(0, -1).join(", ")}, and ${names.at(-1)}`

/** A screen's row says how many views it switches between, and names the first few. */
export const describeScreenViews = (
  viewNames: string[],
) => {
  if (viewNames.length === 0) {
    return "Screen"
  }
  const count =
    viewNames.length === 1
      ? "1 view"
      : `${viewNames.length} views`
  const shown = viewNames.slice(0, namedViewsShown)
  const remaining = viewNames.length - shown.length
  return `${count}: ${joinNames(
    remaining > 0 ? [...shown, `${remaining} more`] : shown,
  )}`
}

const toSearchWords = (query: string) =>
  query.toLowerCase().split(/\s+/).filter(Boolean)

const getIsMatch = ({
  words,
  texts,
}: {
  words: string[]
  texts: string[]
}) => {
  const haystack = texts.join(" ").toLowerCase()
  return words.every((word) => haystack.includes(word))
}

/**
 * Arrange a server's pages for the "Add window" list: the pages this computer
 * opens most, then the screens, then each screen's views under that screen's
 * name, then the views no screen shows. Pages made only for small displays,
 * such as a watch face, come last. A view on two screens is listed under both,
 * because the screen is how a person finds it. The search keeps a row whose name, id,
 * path, or group matches every word typed, in any order.
 */
export const groupPages = ({
  pages,
  query,
  openedPaths,
}: {
  pages: CastkitPage[]
  query: string
  /** The paths of the pages this computer opens, the most opened first. */
  openedPaths: string[]
}): PageGroup[] => {
  const words = toSearchWords(query)
  const allScreens = pages.filter(
    (page) => page.kind === "screen",
  )
  const smallScreens = allScreens.filter(
    getIsMadeForSmallDisplays,
  )
  const screens = allScreens.filter(
    (screen) => !smallScreens.includes(screen),
  )
  const viewById = new Map(
    pages
      .filter((page) => page.kind === "view")
      .map((page) => [page.id, page]),
  )
  const viewsOf = (screen: CastkitPage) =>
    screen.viewIds
      .map((viewId) => viewById.get(viewId))
      .filter((view) => view !== undefined)
  const viewEntry = (view: CastkitPage): PageEntry => ({
    page: view,
    detail: view.path,
  })
  const screenEntry = (screen: CastkitPage): PageEntry => ({
    page: screen,
    detail: describeScreenViews(
      viewsOf(screen).map((view) => view.name),
    ),
  })
  const viewIdsOnScreens = new Set(
    screens.flatMap((screen) => screen.viewIds),
  )
  const viewIdsOnSmallScreens = new Set(
    smallScreens.flatMap((screen) => screen.viewIds),
  )
  const smallViews = [...viewById.values()].filter(
    (view) =>
      getIsMadeForSmallDisplays(view) ||
      // Its own size says more than the screens it is on.
      (view.displaySizes.length === 0 &&
        viewIdsOnSmallScreens.has(view.id) &&
        !viewIdsOnScreens.has(view.id)),
  )
  const openedGroup: PageGroup = {
    key: "opened",
    heading: "Opened most on this computer",
    entries: openedPaths
      .map((path) =>
        pages.find((page) => page.path === path),
      )
      .filter((page) => page !== undefined)
      .slice(0, openedPagesShown)
      .filter((page) =>
        getIsMatch({
          words,
          texts: [page.name, page.id, page.path],
        }),
      )
      .map((page) =>
        page.kind === "screen"
          ? screenEntry(page)
          : viewEntry(page),
      ),
  }
  const screenGroup: PageGroup = {
    key: "screens",
    heading: "Screens",
    entries: screens
      .filter((screen) =>
        getIsMatch({
          words,
          texts: [
            screen.name,
            screen.id,
            screen.path,
            "screen",
            ...viewsOf(screen).map((view) => view.name),
          ],
        }),
      )
      .map(screenEntry),
  }
  const screenViewGroups = screens.map(
    (screen): PageGroup => ({
      key: `screen:${screen.id}`,
      heading: `On the ${screen.name} screen`,
      entries: viewsOf(screen)
        .filter((view) => !smallViews.includes(view))
        .filter((view) =>
          getIsMatch({
            words,
            texts: [
              view.name,
              view.id,
              view.path,
              screen.name,
            ],
          }),
        )
        .map(viewEntry),
    }),
  )
  const looseGroup: PageGroup = {
    key: "views",
    heading:
      screens.length > 0 ? "Not on a screen" : "Views",
    entries: [...viewById.values()]
      .filter(
        (view) =>
          !viewIdsOnScreens.has(view.id) &&
          !smallViews.includes(view),
      )
      .filter((view) =>
        getIsMatch({
          words,
          texts: [view.name, view.id, view.path],
        }),
      )
      .map(viewEntry),
  }
  const smallGroup: PageGroup = {
    key: "small",
    heading: "Made for small displays",
    entries: [...smallScreens, ...smallViews]
      .filter((page) =>
        getIsMatch({
          words,
          texts: [page.name, page.id, page.path, page.kind],
        }),
      )
      .map((page) =>
        page.kind === "screen"
          ? screenEntry(page)
          : viewEntry(page),
      )
      .map(({ page, detail }) => ({
        page,
        detail: [
          detail,
          ...page.displaySizes.map(
            ({ width, height }) => `${width} x ${height}`,
          ),
        ].join(" · "),
      })),
  }
  return [
    openedGroup,
    screenGroup,
    ...screenViewGroups,
    looseGroup,
    smallGroup,
  ].filter((group) => group.entries.length > 0)
}
