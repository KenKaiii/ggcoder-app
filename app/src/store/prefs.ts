// The phone's own settings (theme, motion, haptics), kept with MMKV. Nothing
// secret lives here: the pairing is in the Keychain.
import { useSyncExternalStore } from 'react'
import { MMKV } from 'nitro-mmkv'
import { A11y } from 'app-ggtext'
import { setHapticsEnabled } from '../platform'

export type ThemePref = 'system' | 'dark' | 'light'
export type MotionPref = 'system' | 'reduced'

export interface Prefs {
  theme: ThemePref
  motion: MotionPref
  haptics: boolean
}

const storage = new MMKV({ id: 'gg-prefs' })
const listeners = new Set<() => void>()

function read(): Prefs {
  const theme = storage.getString('theme')
  const motion = storage.getString('motion')
  return {
    theme: theme === 'dark' || theme === 'light' ? theme : 'system',
    motion: motion === 'reduced' ? 'reduced' : 'system',
    haptics: storage.getBoolean('haptics') ?? true,
  }
}

let current = read()
let systemReduced = A11y.isReduceMotionEnabled()
setHapticsEnabled(current.haptics)
A11y.addReduceMotionListener((on) => {
  systemReduced = on
  current = { ...current }
  for (const l of [...listeners]) l()
})

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
  storage.set(key, value)
  current = { ...current, [key]: value }
  if (key === 'haptics') setHapticsEnabled(value as boolean)
  for (const l of [...listeners]) l()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, () => current)
}

/** Motion is off when the system's Reduce Motion is on, or the app's setting asks. */
export function useReducedMotion(): boolean {
  const prefs = usePrefs()
  return prefs.motion === 'reduced' || systemReduced
}

export const motionReduced = (): boolean => current.motion === 'reduced' || systemReduced
