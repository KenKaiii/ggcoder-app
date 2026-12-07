// Byte helpers that run on Hermes, which has no TextEncoder, atob or Buffer.

export function utf8Encode(s: string): Uint8Array {
  const out: number[] = []
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i)
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1)
      if (d >= 0xdc00 && d <= 0xdfff) {
        c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00)
        i++
      } else c = 0xfffd
    } else if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd
    if (c < 0x80) out.push(c)
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63))
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63))
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63))
  }
  return new Uint8Array(out)
}

/** UTF-8 to text, replacing bad bytes as the WHATWG decoder does. */
export function utf8Decode(b: Uint8Array): string {
  let s = ''
  let units: number[] = []
  let need = 0
  let seen = 0
  let cp = 0
  let lower = 0x80
  let upper = 0xbf
  const push = (c: number) => {
    if (c >= 0x10000) units.push(0xd800 + ((c - 0x10000) >> 10), 0xdc00 + ((c - 0x10000) & 0x3ff))
    else units.push(c)
    if (units.length > 8192) {
      s += String.fromCharCode(...units)
      units = []
    }
  }
  for (let i = 0; i < b.length; i++) {
    const x = b[i]!
    if (need === 0) {
      if (x <= 0x7f) push(x)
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
      } else push(0xfffd)
      continue
    }
    if (x < lower || x > upper) {
      need = seen = cp = 0
      lower = 0x80
      upper = 0xbf
      push(0xfffd)
      i-- // the byte starts over
      continue
    }
    lower = 0x80
    upper = 0xbf
    cp = (cp << 6) | (x & 0x3f)
    if (++seen === need) {
      push(cp)
      need = seen = cp = 0
    }
  }
  if (need) push(0xfffd)
  return s + String.fromCharCode(...units)
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const B64_INDEX = (() => {
  const t = new Int16Array(128).fill(-1)
  for (let i = 0; i < 64; i++) t[B64.charCodeAt(i)] = i
  t['-'.charCodeAt(0)] = 62
  t['_'.charCodeAt(0)] = 63
  return t
})()

export function toBase64(b: Uint8Array, url = false): string {
  let s = ''
  let i = 0
  for (; i + 2 < b.length; i += 3) {
    const n = (b[i]! << 16) | (b[i + 1]! << 8) | b[i + 2]!
    s += B64[n >> 18]! + B64[(n >> 12) & 63]! + B64[(n >> 6) & 63]! + B64[n & 63]!
  }
  const rest = b.length - i
  if (rest === 1) {
    const n = b[i]! << 16
    s += B64[n >> 18]! + B64[(n >> 12) & 63]! + (url ? '' : '==')
  } else if (rest === 2) {
    const n = (b[i]! << 16) | (b[i + 1]! << 8)
    s += B64[n >> 18]! + B64[(n >> 12) & 63]! + B64[(n >> 6) & 63]! + (url ? '' : '=')
  }
  return url ? s.replace(/\+/g, '-').replace(/\//g, '_') : s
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
