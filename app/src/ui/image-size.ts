// An image's size from its header, so a row is laid out once, before the image decodes.
import { fromBase64 } from '../wire/bytes'

/** Pixel width and height from a PNG, JPEG, GIF, WebP or BMP header; null when it can't tell. */
export function imageSize(b: Uint8Array): { width: number; height: number } | null {
  const u16 = (i: number, le = false) => (le ? b[i]! | (b[i + 1]! << 8) : (b[i]! << 8) | b[i + 1]!)
  const u32 = (i: number) => ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0
  const u24le = (i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16)
  const ascii = (i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0))
  const ok = (width: number, height: number) => (width > 0 && height > 0 ? { width, height } : null)
  if (b.length >= 24 && b[0] === 0x89 && ascii(1, 'PNG')) return ok(u32(16), u32(20))
  if (b.length >= 10 && ascii(0, 'GIF8')) return ok(u16(6, true), u16(8, true))
  if (b.length >= 26 && ascii(0, 'BM')) {
    const h = b[22]! | (b[23]! << 8) | (b[24]! << 16) | (b[25]! << 24)
    return ok(u16(18, true) | (u16(20, true) << 16), Math.abs(h))
  }
  if (b.length >= 30 && ascii(0, 'RIFF') && ascii(8, 'WEBP')) {
    if (ascii(12, 'VP8X')) return ok(u24le(24) + 1, u24le(27) + 1)
    if (ascii(12, 'VP8L')) {
      const bits = b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24)
      return ok((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1)
    }
    if (ascii(12, 'VP8 ')) return ok(u16(26, true) & 0x3fff, u16(28, true) & 0x3fff)
    return null
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    // Walk the segments to the first start-of-frame.
    let i = 2
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null
      const marker = b[i + 1]!
      if (marker === 0xff) {
        i++
        continue
      }
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return ok(u16(i + 7), u16(i + 5))
      i += 2 + u16(i + 2)
    }
  }
  return null
}

/** A data URL's image size, without decoding the whole of a large image. */
export function dataUrlSize(src: string): { width: number; height: number } | null {
  const m = /^data:[^;]+;base64,(.+)$/.exec(src)
  if (!m) return null
  // A JPEG's frame header can sit past its metadata; 64 KB of it covers what cameras write.
  const head = fromBase64(m[1]!.slice(0, 87_384).replace(/=+$/, '').slice(0, Math.floor(Math.min(m[1]!.length, 87_384) / 4) * 4))
  return head ? imageSize(head) : null
}
