// The push seal, a port of the desktop's phone-bridge/push.ts. The app's
// notification extension opens the same bytes with CryptoKit; this copy exists
// to pin the format with vectors.json.
import { chacha20poly1305 } from '@noble/ciphers/chacha.js'
import { concat, fromB64url, toB64url, utf8Decode, utf8Encode } from './bytes'

const PUSH_AAD = utf8Encode('gg-push/1')

/** What a push carries, sealed. */
export interface PushPayload {
  v: 1
  k: 'done' | 'ask'
  t: string
  b: string
  s?: string
  ch?: string
  cwd?: string
}

export function sealPush(key: Uint8Array, payload: PushPayload, nonce: Uint8Array): string {
  return toB64url(concat(nonce, chacha20poly1305(key, nonce, PUSH_AAD).encrypt(utf8Encode(JSON.stringify(payload)))))
}

export function openPush(key: Uint8Array, sealed: string): PushPayload | null {
  try {
    const raw = fromB64url(sealed)
    if (!raw || raw.length < 28) return null
    const p = JSON.parse(utf8Decode(chacha20poly1305(key, raw.slice(0, 12), PUSH_AAD).decrypt(raw.slice(12)))) as PushPayload
    return p && p.v === 1 ? p : null
  } catch {
    return null
  }
}
