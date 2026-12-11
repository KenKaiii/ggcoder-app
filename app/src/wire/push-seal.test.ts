import { describe, expect, test } from 'bun:test'
import { randomBytes } from 'node:crypto'
import vectors from './vectors.json'
import { fromHex } from './bytes'
import { openPush, sealPush, type PushPayload } from './push-seal'

describe('push seal', () => {
  test('matches the shared vector', () => {
    const v = vectors.push
    const message = v.message as PushPayload
    expect(sealPush(fromHex(v.key), message, fromHex(v.nonce))).toBe(v.sealed)
    expect(openPush(fromHex(v.key), v.sealed)).toEqual(message)
  })

  test('fails closed on a wrong key or a flipped byte', () => {
    const key = new Uint8Array(randomBytes(32))
    const sealed = sealPush(key, { v: 1, k: 'ask', t: 'a', b: 'b' }, new Uint8Array(randomBytes(12)))
    expect(openPush(new Uint8Array(randomBytes(32)), sealed)).toBeNull()
    const raw = Buffer.from(sealed, 'base64url')
    raw[15] ^= 1
    expect(openPush(key, raw.toString('base64url'))).toBeNull()
  })
})
