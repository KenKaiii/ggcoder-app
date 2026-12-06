import { describe, expect, test } from 'bun:test'
import { randomBytes } from 'node:crypto'
import vectors from './vectors.json'
import { fromB64url, fromBase64, fromHex, toB64url, toBase64, toHex, utf8Decode, utf8Encode } from './bytes'
import {
  hostOpenKey,
  hostSessionKeys,
  keyPairFromSecret,
  openBox,
  pairingDerivations,
  phoneOpenKey,
  phoneSessionKeys,
  seal,
  tokenHash,
} from './crypto'
import { Reassembler, splitFrame } from './frames'
import { parsePairing } from './link'
import type { PhoneChunkFrame, PhoneFrame } from './protocol'

const rnd = (n: number) => new Uint8Array(randomBytes(n))

describe('bytes', () => {
  test('UTF-8 matches Buffer for every kind of character', () => {
    const samples = ['', 'plain', 'café', '日本語', 'emoji 🙂🚀', 'mixed\u0000\n\t"\\', '\u{10ffff}', 'x'.repeat(20_000) + '🙂']
    for (const s of samples) {
      expect(toHex(utf8Encode(s))).toBe(Buffer.from(s, 'utf8').toString('hex'))
      expect(utf8Decode(utf8Encode(s))).toBe(s)
    }
    for (let i = 0; i < 200; i++) {
      const b = rnd(1 + (i % 40))
      expect(utf8Decode(b)).toBe(Buffer.from(b).toString('utf8'))
    }
    expect(utf8Encode('\ud800x')).toEqual(new Uint8Array(Buffer.from('�x')))
  })

  test('base64 matches Buffer, both alphabets', () => {
    for (let n = 0; n < 70; n++) {
      const b = rnd(n)
      expect(toBase64(b)).toBe(Buffer.from(b).toString('base64'))
      expect(toB64url(b)).toBe(Buffer.from(b).toString('base64url'))
      expect(fromBase64(toBase64(b))).toEqual(b)
      expect(fromB64url(toB64url(b))).toEqual(b)
    }
    expect(fromBase64('a$b=')).toBeNull()
    expect(fromB64url('AAAA', 4)).toBeNull()
    expect(fromB64url('AA+A')).toBeNull()
    expect(fromHex('00ff10')).toEqual(new Uint8Array([0, 255, 16]))
  })
})

describe('crypto', () => {
  test('matches the desktop vectors', () => {
    const v = vectors
    const ps = keyPairFromSecret(fromHex(v.phoneStatic.secret))
    const pe = keyPairFromSecret(fromHex(v.phoneEph.secret))
    const hs = keyPairFromSecret(fromHex(v.hostStatic.secret))
    const he = keyPairFromSecret(fromHex(v.hostEph.secret))
    expect(toHex(ps.pub)).toBe(v.phoneStatic.pub)
    expect(toHex(hs.pub)).toBe(v.hostStatic.pub)
    expect(toHex(phoneOpenKey(ps, pe, hs.pub))).toBe(v.openKey)
    expect(toHex(hostOpenKey(hs, ps.pub, pe.pub))).toBe(v.openKey)
    const s = phoneSessionKeys(ps, pe, hs.pub, he.pub)
    expect(toHex(s.c2h)).toBe(v.sessionKeys.c2h)
    expect(toHex(s.h2c)).toBe(v.sessionKeys.h2c)
    const h = hostSessionKeys(hs, he, ps.pub, pe.pub)
    expect(toHex(h.c2h)).toBe(v.sessionKeys.c2h)
    expect(seal(s.c2h, 'c2h', v.box.message, fromHex(v.box.nonce))).toEqual(v.box.sealed)
    expect(openBox(s.c2h, 'c2h', v.box.sealed)).toEqual(v.box.message)
    expect(pairingDerivations(fromHex(v.pairing.secret))).toEqual({ relayToken: v.pairing.relayToken, proof: v.pairing.proof })
    expect(tokenHash(v.tokenHash.token)).toBe(v.tokenHash.hash)
  })

  test('boxes refuse the wrong key, direction or tampering', () => {
    const key = rnd(32)
    const box = seal(key, 'h2c', { hi: '🙂' }, rnd(24))
    expect(openBox(key, 'h2c', box)).toEqual({ hi: '🙂' })
    expect(openBox(key, 'c2h', box)).toBeNull()
    expect(openBox(rnd(32), 'h2c', box)).toBeNull()
    const c = Buffer.from(box.c, 'base64')
    c[3]! ^= 1
    expect(openBox(key, 'h2c', { ...box, c: c.toString('base64') })).toBeNull()
  })
})

describe('frames', () => {
  test('large frames split and come back whole, in any order', () => {
    let n = 0
    const frame: PhoneFrame = { k: 'box', box: { n: 'x', c: 'é'.repeat(1_200_000) } }
    const pieces = splitFrame(frame, () => `id${++n}`) as PhoneChunkFrame[]
    expect(pieces.length).toBe(3)
    const r = new Reassembler()
    expect(r.push(pieces[2]!, 0)).toBeNull()
    expect(r.push(pieces[0]!, 0)).toBeNull()
    expect(r.push(pieces[1]!, 0)).toEqual(frame)
    expect(splitFrame({ k: 'reject', reason: 'bad_box' }, () => 'x')).toHaveLength(1)
  })
})

describe('pairing codes', () => {
  const payload = {
    v: 1,
    relay: 'wss://relay.example.com',
    room: 'a'.repeat(32),
    key: toB64url(rnd(32)),
    secret: toB64url(rnd(32)),
    name: 'Mac',
    exp: 10_000,
  }
  const code = Buffer.from(JSON.stringify(payload)).toString('base64url')

  test('reads the link or the bare code', () => {
    expect(parsePairing(`ggcoder://pair?d=${code}`, 0)).toEqual(payload as never)
    expect(parsePairing(`  ${code}\n`, 0).room).toBe(payload.room)
  })

  test('refuses expired, foreign and damaged codes with a reason', () => {
    expect(() => parsePairing(`ggcoder://pair?d=${code}`, 10_000)).toThrow(/expired/)
    expect(() => parsePairing('https://example.com', 0)).toThrow(/isn't a GG Coder pairing code/)
    expect(() => parsePairing(`ggcoder://pair?d=${code.slice(0, 50)}`, 0)).toThrow()
    const bad = Buffer.from(JSON.stringify({ ...payload, relay: 'http://x' })).toString('base64url')
    expect(() => parsePairing(bad, 0)).toThrow(/understands/)
  })
})
