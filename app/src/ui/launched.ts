import { useSyncExternalStore } from 'react'

// Whether the launch splash has gone, so what plays on the first screen isn't spent behind it.
let launched = false
const listeners = new Set<() => void>()

export function markLaunched(): void {
  if (launched) return
  launched = true
  for (const l of listeners) l()
}

export function useLaunched(): boolean {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => launched,
  )
}
