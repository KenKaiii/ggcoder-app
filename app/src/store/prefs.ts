// The phone's own settings (the theme, notifications, sounds), kept with MMKV.
// Nothing secret lives here: the pairing and the push key are in the Keychain.
// Motion follows the phone's Reduce Motion setting; haptics are always on.
import { useSyncExternalStore } from 'react'
import { MMKV } from 'nitro-mmkv'
import { A11y } from 'app-ggtext'

export type ThemePref = 'system' | 'dark' | 'light'

export interface Prefs {
  theme: ThemePref
  /** Push notifications (store/push.ts NotifyPrefs). */
  notify: boolean
  notifyDone: boolean
  notifyAsk: boolean
  notifySound: boolean
  notifyAsked: boolean
  /** GG's sounds while the app is open. */
  sounds: boolean
}

const FLAGS = { notify: true, notifyDone: true, notifyAsk: true, notifySound: true, notifyAsked: false, sounds: true } as const

const storage = new MMKV({ id: 'gg-prefs' })
const listeners = new Set<() => void>()

function read(): Prefs {
  const theme = storage.getString('theme')
  const flag = (k: keyof typeof FLAGS) => storage.getBoolean(k) ?? FLAGS[k]
  return {
    theme: theme === 'dark' || theme === 'light' ? theme : 'system',
    notify: flag('notify'),
    notifyDone: flag('notifyDone'),
    notifyAsk: flag('notifyAsk'),
    notifySound: flag('notifySound'),
    notifyAsked: flag('notifyAsked'),
    sounds: flag('sounds'),
  }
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

/** Outside React: the prefs now, and each change. */
export const prefsNow = (): Prefs => current
export function onPrefs(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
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
