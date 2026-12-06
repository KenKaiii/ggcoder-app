// End-to-end encryption, a line-for-line port of the desktop's
// phone-bridge/crypto.ts; vectors.json pins both to the same bytes.
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js'
import { x25519 } from '@noble/curves/ed25519.js'
import { hkdf } from '@noble/hashes/hkdf.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { concat, fromBase64, toB64url, toBase64, toHex, utf8Decode, utf8Encode } from './bytes'
import type { SealedBox } from './protocol'

export type BoxLabel = 'open' | 'c2h' | 'h2c'
export type Random = (n: number) => Uint8Array

export interface KeyPair {
  secret: Uint8Array
  pub: Uint8Array
}

export function keyPairFromSecret(secret: Uint8Array): KeyPair {
  return { secret, pub: x25519.getPublicKey(secret) }
}

export const newKeyPair = (random: Random): KeyPair => keyPairFromSecret(random(32))

const dh = (secret: Uint8Array, pub: Uint8Array) => x25519.getSharedSecret(secret, pub)

export function phoneOpenKey(phoneStatic: KeyPair, phoneEph: KeyPair, hostStaticPub: Uint8Array): Uint8Array {
  const ikm = concat(dh(phoneEph.secret, hostStaticPub), dh(phoneStatic.secret, hostStaticPub))
  return hkdf(sha256, ikm, phoneEph.pub, utf8Encode('gg-phone/1 open'), 32)
}

export function hostOpenKey(hostStatic: KeyPair, phoneStaticPub: Uint8Array, phoneEphPub: Uint8Array): Uint8Array {
  const ikm = concat(dh(hostStatic.secret, phoneEphPub), dh(hostStatic.secret, phoneStaticPub))
  return hkdf(sha256, ikm, phoneEphPub, utf8Encode('gg-phone/1 open'), 32)
}

export interface SessionKeys {
  c2h: Uint8Array
  h2c: Uint8Array
}

function split(ikm: Uint8Array, phoneEphPub: Uint8Array, hostEphPub: Uint8Array): SessionKeys {
  const okm = hkdf(sha256, ikm, concat(phoneEphPub, hostEphPub), utf8Encode('gg-phone/1 session'), 64)
  return { c2h: okm.slice(0, 32), h2c: okm.slice(32, 64) }
}

export function phoneSessionKeys(
  phoneStatic: KeyPair,
  phoneEph: KeyPair,
  hostStaticPub: Uint8Array,
  hostEphPub: Uint8Array,
): SessionKeys {
  const ikm = concat(
    dh(phoneEph.secret, hostEphPub),
    dh(phoneEph.secret, hostStaticPub),
    dh(phoneStatic.secret, hostEphPub),
    dh(phoneStatic.secret, hostStaticPub),
  )
  return split(ikm, phoneEph.pub, hostEphPub)
}

export function hostSessionKeys(
  hostStatic: KeyPair,
  hostEph: KeyPair,
  phoneStaticPub: Uint8Array,
  phoneEphPub: Uint8Array,
): SessionKeys {
  const ikm = concat(
    dh(hostEph.secret, phoneEphPub),
    dh(hostStatic.secret, phoneEphPub),
    dh(hostEph.secret, phoneStaticPub),
    dh(hostStatic.secret, phoneStaticPub),
  )
  return split(ikm, phoneEphPub, hostEph.pub)
}

const aad = (label: BoxLabel) => utf8Encode(`gg-phone/1 ${label}`)

export function seal(key: Uint8Array, label: BoxLabel, message: unknown, nonce: Uint8Array): SealedBox {
  const c = xchacha20poly1305(key, nonce, aad(label)).encrypt(utf8Encode(JSON.stringify(message)))
  return { n: toBase64(nonce), c: toBase64(c) }
}

export function openBox<T = unknown>(key: Uint8Array, label: BoxLabel, box: SealedBox | undefined): T | null {
  try {
    if (!box || typeof box.n !== 'string' || typeof box.c !== 'string') return null
    const nonce = fromBase64(box.n)
    const c = fromBase64(box.c)
    if (!nonce || nonce.length !== 24 || !c) return null
    return JSON.parse(utf8Decode(xchacha20poly1305(key, nonce, aad(label)).decrypt(c))) as T
  } catch {
    return null
  }
}

export function pairingDerivations(secret: Uint8Array): { relayToken: string; proof: string } {
  const derive = (info: string) => toB64url(hkdf(sha256, secret, new Uint8Array(0), utf8Encode(info), 32))
  return { relayToken: derive('gg-phone/1 relay-token'), proof: derive('gg-phone/1 pair-proof') }
}

export const tokenHash = (token: string): string => toHex(sha256(utf8Encode(token)))
