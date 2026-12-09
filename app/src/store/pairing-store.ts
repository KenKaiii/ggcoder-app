// The pairing in the Keychain. A Keychain that can't be read (no entitlement on an unsigned
// Simulator build, or locked) means "not paired" rather than an app that can't start; one that
// can't be written keeps the pairing for this run only.
import type { Credentials } from '../wire/link'

export interface SecretStore {
  get(key: string): string | undefined
  set(key: string, value: string): void
  remove(key: string): boolean
}

const CREDENTIALS_KEY = 'gg.pairing'

export function pairingStore(secrets: SecretStore, log: (message: string) => void) {
  let memory: Credentials | null | undefined
  const failed = (what: string, err: unknown) => log(`Keychain ${what} failed: ${err instanceof Error ? err.message : String(err)}`)
  return {
    load(): Credentials | null {
      if (memory !== undefined) return memory
      let raw: string | undefined
      try {
        raw = secrets.get(CREDENTIALS_KEY)
      } catch (err) {
        failed('read', err)
        return null
      }
      if (!raw) return null
      try {
        const c = JSON.parse(raw) as Credentials
        return c?.v === 1 && typeof c.token === 'string' ? c : null
      } catch {
        return null
      }
    },
    save(c: Credentials | null): void {
      try {
        if (c) secrets.set(CREDENTIALS_KEY, JSON.stringify(c))
        else secrets.remove(CREDENTIALS_KEY)
        memory = undefined
      } catch (err) {
        failed(c ? 'write' : 'delete', err)
        memory = c
      }
    },
  }
}
