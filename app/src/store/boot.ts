// The running app's store: the Keychain pairing, the native relay socket, and
// the OS's secure random bytes.
import { onAppActive, randomBytes, secrets } from '../platform'
import { PhoneLink } from '../wire/link'
import { nativeSocket } from '../wire/socket'
import { AppStore, type LinkLike } from './app'
import { pairingStore } from './pairing-store'

export const linkDeps = { socket: nativeSocket, random: randomBytes, log: (m: string) => console.log(`[link] ${m}`) }

const pairing = pairingStore(secrets, (m) => console.log(`[pairing] ${m}`))

let made: AppStore | null = null

export function createAppStore(): AppStore {
  // One store per run: a window iOS rebuilds (it may drop a background scene) keeps the live link, not a second one.
  if (made) return made
  const store = new AppStore({
    makeLink: (c): LinkLike => PhoneLink.resume(linkDeps, c),
    loadCredentials: () => pairing.load(),
    saveCredentials: (c) => pairing.save(c),
  })
  onAppActive(() => store.wake())
  made = store
  return store
}
