// Byte helpers that run on Hermes, which has no TextEncoder, atob or Buffer.

export function utf8Encode(s: string): Uint8Array {
  // Sized first, then filled: no growing array, no copy at the end.
  let n = 0
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c < 0x80) n += 1
    else if (c < 0x800) n += 2
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1)
      if (d >= 0xdc00 && d <= 0xdfff) {
        n += 4
        i++
      } else n += 3
    } else n += 3
  }
  const out = new Uint8Array(n)
  let o = 0
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i)
    if (c < 0x80) {
      out[o++] = c
      continue
    }
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1)
      if (d >= 0xdc00 && d <= 0xdfff) {
        c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00)
        i++
      } else c = 0xfffd
    } else if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd
    if (c < 0x800) {
      out[o++] = 0xc0 | (c >> 6)
      out[o++] = 0x80 | (c & 63)
    } else if (c < 0x10000) {
      out[o++] = 0xe0 | (c >> 12)
      out[o++] = 0x80 | ((c >> 6) & 63)
      out[o++] = 0x80 | (c & 63)
    } else {
      out[o++] = 0xf0 | (c >> 18)
      out[o++] = 0x80 | ((c >> 12) & 63)
      out[o++] = 0x80 | ((c >> 6) & 63)
      out[o++] = 0x80 | (c & 63)
    }
  }
  return out
}

/** UTF-16 code units per String.fromCharCode call: well under any engine's argument limit. */
const CHUNK = 8192

/** UTF-8 to text, replacing bad bytes as the WHATWG decoder does. */
export function utf8Decode(b: Uint8Array): string {
  const parts: string[] = []
  // Room for a whole chunk plus one surrogate pair, so a pair is never split across calls.
  const units = new Array<number>(Math.min(b.length, CHUNK) + 2)
  let u = 0
  let need = 0
  let seen = 0
  let cp = 0
  let lower = 0x80
  let upper = 0xbf
  for (let i = 0; i < b.length; i++) {
    if (u >= CHUNK) {
      parts.push(String.fromCharCode.apply(null, units.slice(0, u)))
      u = 0
    }
    const x = b[i]!
    if (need === 0) {
      if (x <= 0x7f) units[u++] = x
      else if (x >= 0xc2 && x <= 0xdf) (need = 1), (cp = x & 0x1f)
      else if (x >= 0xe0 && x <= 0xef) {
        if (x === 0xe0) lower = 0xa0
        if (x === 0xed) upper = 0x9f
        need = 2
        cp = x & 0x0f
      } else if (x >= 0xf0 && x <= 0xf4) {
        if (x === 0xf0) lower = 0x90
        if (x === 0xf4) upper = 0x8f
        need = 3
        cp = x & 0x07
      } else units[u++] = 0xfffd
      continue
    }
    if (x < lower || x > upper) {
      need = seen = cp = 0
      lower = 0x80
      upper = 0xbf
      units[u++] = 0xfffd
      i-- // the byte starts over
      continue
    }
    lower = 0x80
    upper = 0xbf
    cp = (cp << 6) | (x & 0x3f)
    if (++seen === need) {
      if (cp >= 0x10000) {
        units[u++] = 0xd800 + ((cp - 0x10000) >> 10)
        units[u++] = 0xdc00 + ((cp - 0x10000) & 0x3ff)
      } else units[u++] = cp
      need = seen = cp = 0
    }
  }
  if (need) units[u++] = 0xfffd
  parts.push(String.fromCharCode.apply(null, units.slice(0, u)))
  return parts.length === 1 ? parts[0]! : parts.join('')
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const B64_INDEX = (() => {
  const t = new Int16Array(128).fill(-1)
  for (let i = 0; i < 64; i++) t[B64.charCodeAt(i)] = i
  t['-'.charCodeAt(0)] = 62
  t['_'.charCodeAt(0)] = 63
  return t
})()

const B64_URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const B64_CODES = Array.from(B64, (c) => c.charCodeAt(0))
const B64_URL_CODES = Array.from(B64_URL, (c) => c.charCodeAt(0))

export function toBase64(b: Uint8Array, url = false): string {
  const T = url ? B64_URL_CODES : B64_CODES
  const parts: string[] = []
  // Character codes, a chunk at a time (a multiple of 4), turned into text in one call each.
  const codes = new Array<number>(Math.min(CHUNK, Math.ceil(b.length / 3) * 4))
  let c = 0
  let i = 0
  for (; i + 2 < b.length; i += 3) {
    const n = (b[i]! << 16) | (b[i + 1]! << 8) | b[i + 2]!
    codes[c++] = T[n >> 18]!
    codes[c++] = T[(n >> 12) & 63]!
    codes[c++] = T[(n >> 6) & 63]!
    codes[c++] = T[n & 63]!
    if (c === CHUNK) {
      parts.push(String.fromCharCode.apply(null, codes))
      c = 0
    }
  }
  const rest = b.length - i
  if (rest === 1) {
    const n = b[i]! << 16
    codes[c++] = T[n >> 18]!
    codes[c++] = T[(n >> 12) & 63]!
    if (!url) (codes[c++] = 61), (codes[c++] = 61)
  } else if (rest === 2) {
    const n = (b[i]! << 16) | (b[i + 1]! << 8)
    codes[c++] = T[n >> 18]!
    codes[c++] = T[(n >> 12) & 63]!
    codes[c++] = T[(n >> 6) & 63]!
    if (!url) codes[c++] = 61
  }
  if (c > 0) parts.push(String.fromCharCode.apply(null, c === codes.length ? codes : codes.slice(0, c)))
  return parts.length === 1 ? parts[0]! : parts.join('')
}

/** Standard or url-safe base64, padded or not; null on any stray character. */
export function fromBase64(s: string): Uint8Array | null {
  const clean = s.replace(/=+$/, '')
  if (clean.length % 4 === 1) return null
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4))
  let o = 0
  let acc = 0
  let bits = 0
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i)
    const v = code < 128 ? B64_INDEX[code]! : -1
    if (v < 0) return null
    acc = (acc << 6) | v
    bits += 6
    if (bits >= 8) {
      bits -= 8
      out[o++] = (acc >> bits) & 0xff
    }
  }
  return out
}

export const toB64url = (b: Uint8Array) => toBase64(b, true)

/** Canonical base64url of exactly `len` bytes, or null. */
export function fromB64url(s: unknown, len?: number): Uint8Array | null {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]*$/.test(s)) return null
  const b = fromBase64(s)
  if (!b || (len !== undefined && b.length !== len) || toB64url(b) !== s) return null
  return b
}

// Lookup tables: Hermes radix conversion (toString/parseInt with a radix) is slow per byte.
const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))

export function toHex(b: Uint8Array): string {
  let s = ''
  for (const x of b) s += HEX[x]
  return s
}

/** A hex digit's value, or -1 when it isn't one. */
function nibble(c: number): number {
  if (c >= 48 && c <= 57) return c - 48
  if (c >= 97 && c <= 102) return c - 87
  if (c >= 65 && c <= 70) return c - 55
  return -1
}

export function fromHex(h: string): Uint8Array {
  const out = new Uint8Array(h.length / 2)
  for (let i = 0; i < out.length; i++) {
    const hi = nibble(h.charCodeAt(i * 2))
    const lo = nibble(h.charCodeAt(i * 2 + 1))
    // Anything odd keeps parseInt's exact behaviour.
    out[i] = hi >= 0 && lo >= 0 ? hi * 16 + lo : parseInt(h.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

export function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

export function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a[i]! ^ b[i]!
  return d === 0
}
