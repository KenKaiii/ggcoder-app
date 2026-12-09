import { describe, expect, test } from 'bun:test'
import type { Credentials } from '../wire/link'
import { pairingStore, type SecretStore } from './pairing-store'

const creds = { v: 1, relay: 'wss://r', room: 'r', hostKey: 'h', phoneSecret: 's', deviceId: 'd', token: 't', machine: { name: 'Mac', platform: 'darwin' } } as Credentials

function memoryStore(): SecretStore & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return { data, get: (k) => data.get(k), set: (k, v) => void data.set(k, v), remove: (k) => data.delete(k) }
}

describe('pairing store', () => {
  test('saves, loads and forgets the pairing', () => {
    const store = pairingStore(memoryStore(), () => {})
    expect(store.load()).toBe(null)
    store.save(creds)
    expect(store.load()).toEqual(creds)
    store.save(null)
    expect(store.load()).toBe(null)
  })

  test("a Keychain that can't be read means not paired, not a crash", () => {
    const logs: string[] = []
    const broken: SecretStore = {
      get: () => {
        throw new Error('get: Keychain read failed (-34018)')
      },
      set: () => {
        throw new Error('set: Keychain write failed (-34018)')
      },
      remove: () => {
        throw new Error('remove: Keychain delete failed (-34018)')
      },
    }
    const store = pairingStore(broken, (m) => logs.push(m))
    expect(store.load()).toBe(null)
    // A pairing it can't write is kept for this run.
    store.save(creds)
    expect(store.load()).toEqual(creds)
    store.save(null)
    expect(store.load()).toBe(null)
    expect(logs[0]).toContain('Keychain read failed (-34018)')
  })

  test('a damaged entry reads as not paired', () => {
    const secrets = memoryStore()
    secrets.data.set('gg.pairing', '{nope')
    expect(pairingStore(secrets, () => {}).load()).toBe(null)
  })
})
