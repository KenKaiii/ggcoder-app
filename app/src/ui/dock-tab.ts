import { useSyncExternalStore } from 'react'

/** Home's pages, switched from the dock in place: the channels, a new channel and your computer's settings. */
export type DockTab = 'channels' | 'newChannel' | 'computer'

let tab: DockTab = 'channels'
const listeners = new Set<() => void>()

export function setDockTab(next: DockTab): void {
  if (next === tab) return
  tab = next
  for (const l of listeners) l()
}

export function useDockTab(): DockTab {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => tab,
  )
}
