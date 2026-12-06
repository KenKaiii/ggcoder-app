// The running app's store: the Keychain pairing, the native relay socket, and
// the OS's secure random bytes.
import { randomBytes, secrets } from '../platform'
import { PhoneLink, type Credentials } from '../wire/link'
import { nativeSocket } from '../wire/socket'
import { AppStore, type LinkLike } from './app'

const CREDENTIALS_KEY = 'gg.pairing'

export const linkDeps = { socket: nativeSocket, random: randomBytes, log: (m: string) => console.log(`[link] ${m}`) }

function loadCredentials(): Credentials | null {
  const raw = secrets.get(CREDENTIALS_KEY)
  if (!raw) return null
  try {
    const c = JSON.parse(raw) as Credentials
    return c?.v === 1 && typeof c.token === 'string' ? c : null
  } catch {
    return null
  }
}

function saveCredentials(c: Credentials | null): void {
  if (c) secrets.set(CREDENTIALS_KEY, JSON.stringify(c))
  else secrets.remove(CREDENTIALS_KEY)
}

export function createAppStore(): AppStore {
  return new AppStore({
    makeLink: (c): LinkLike => PhoneLink.resume(linkDeps, c),
    loadCredentials,
    saveCredentials,
  })
}
