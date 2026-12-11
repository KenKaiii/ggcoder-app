// A question answered in the message box folds away there first: its answered card waits, then arrives
// in the chat once the card has gone, rather than moving the chat while it folds.
import { useSyncExternalStore } from 'react'

const held = new Set<string>()
const released = new Map<string, number>()
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l))

export const askHoldKey = (sessionKey: string, itemId: number): string => `${sessionKey}:${itemId}`

export function holdAsk(key: string): void {
  if (held.has(key)) return
  held.add(key)
  emit()
}

/** Shows the card again; `at` marks when, so it arrives as a new row does. */
export function releaseAsk(key: string, at = Date.now()): void {
  if (!held.delete(key)) return
  released.set(key, at)
  for (const [k, when] of released) if (at - when > 10_000) released.delete(k)
  emit()
}

export const askHeld = (key: string): boolean => held.has(key)
export const askReleasedAt = (key: string): number => released.get(key) ?? 0

/** Whether the row is held back, and when it was let go (0: never held). */
export function useAskHold(key: string | null): { held: boolean; releasedAt: number } {
  const isHeld = useSyncExternalStore(subscribe, () => (key === null ? false : held.has(key)))
  const at = useSyncExternalStore(subscribe, () => (key === null ? 0 : (released.get(key) ?? 0)))
  return { held: isHeld, releasedAt: at }
}

/** A held card is let go once the box shows something else: another question can follow without a fold. */
export const holdOutlived = (heldKey: string | null, shownKey: string | null, shown: boolean): boolean =>
  heldKey !== null && shown && shownKey !== heldKey
