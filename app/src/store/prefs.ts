// The phone's own settings (the theme), kept with MMKV. Nothing secret lives
// here: the pairing is in the Keychain. Motion follows the phone's Reduce
// Motion setting; haptics are always on.
import { useSyncExternalStore } from 'react'
import { MMKV } from 'nitro-mmkv'
import { A11y } from 'app-ggtext'

export type ThemePref = 'system' | 'dark' | 'light'

export interface Prefs {
  theme: ThemePref
}

const storage = new MMKV({ id: 'gg-prefs' })
const listeners = new Set<() => void>()

function read(): Prefs {
  const theme = storage.getString('theme')
  return { theme: theme === 'dark' || theme === 'light' ? theme : 'system' }
}

let current = read()
let systemReduced = A11y.isReduceMotionEnabled()
A11y.addReduceMotionListener((on) => {
  systemReduced = on
  current = { ...current }
  for (const l of [...listeners]) l()
})

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
  storage.set(key, value)
  current = { ...current, [key]: value }
  for (const l of [...listeners]) l()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, () => current)
}

/** Motion is off while the phone's Reduce Motion is on. */
export function useReducedMotion(): boolean {
  usePrefs()
  return systemReduced
}

export const motionReduced = (): boolean => systemReduced
