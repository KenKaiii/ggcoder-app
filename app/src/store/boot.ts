// The running app's store: the Keychain pairing, the native relay socket, the
// OS's secure random bytes, push notifications and GG's sounds.
import { useSyncExternalStore } from 'react'
import { notifications, onAppActive, playSound, randomBytes, secrets } from '../platform'
import { PhoneLink } from '../wire/link'
import { nativeSocket } from '../wire/socket'
import { AppStore, type LinkLike } from './app'
import { pairingStore } from './pairing-store'
import { onPrefs, prefsNow, setPref } from './prefs'
import { PushController, type NotifyAccess } from './push'

export const linkDeps = { socket: nativeSocket, random: randomBytes, log: (m: string) => console.log(`[link] ${m}`) }

const pairing = pairingStore(secrets, (m) => console.log(`[pairing] ${m}`))

let push: PushController | null = null
let made: AppStore | null = null

export function createAppStore(): AppStore {
  // One store per run: a window iOS rebuilds (it may drop a background scene) keeps the live link, not a second one.
  if (made) return made
  const store = new AppStore({
    makeLink: (c): LinkLike => PhoneLink.resume(linkDeps, c),
    loadCredentials: () => pairing.load(),
    saveCredentials: (c) => pairing.save(c),
    cue: (kind) => {
      if (prefsNow().sounds) playSound(kind)
    },
  })
  push = new PushController(store, {
    platform: notifications,
    random: randomBytes,
    prefs: prefsNow,
    setPref,
    onPrefs,
    log: (m) => console.log(`[push] ${m}`),
  })
  push.start()
  onAppActive(() => {
    store.wake()
    // Notifications can be turned on or off in the phone's Settings meanwhile.
    void push?.refresh()
  })
  made = store
  return store
}

/** The app's push controller (made with the store). */
export function pushController(): PushController | null {
  return push
}

const noAccess = () => () => {}
/** Where notification permission stands, for Settings. */
export function useNotifyAccess(): NotifyAccess {
  return useSyncExternalStore((l) => push?.onPermission(l) ?? noAccess(), () => push?.permission ?? 'undetermined')
}
