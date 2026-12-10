// Which page the dock stands for: the top of the stack, looking past the sheets over it.

/** Routes shown as sheets over a page; the page under one keeps its dock. */
const SHEETS = new Set(['More', 'Model', 'Elicit', 'NeedsYou', 'PlanReview'])

/** The pages that have the dock. */
export const DOCK_PAGES = ['Home', 'Channel'] as const
export type DockPage = (typeof DOCK_PAGES)[number]

/** The page under any sheets: the stack's top route that isn't a sheet. */
export function pageOf(state: { index?: number; routes: readonly { name: string }[] } | undefined): string {
  const routes = state?.routes ?? []
  for (let i = Math.min(state?.index ?? routes.length - 1, routes.length - 1); i >= 0; i--) {
    const name = routes[i]!.name
    if (!SHEETS.has(name)) return name
  }
  return 'Home'
}

export const isDockPage = (name: string): name is DockPage => (DOCK_PAGES as readonly string[]).includes(name)
