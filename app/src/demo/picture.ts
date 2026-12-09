// A demo picture made on the phone: a soft two-colour gradient with a few bars, as a PNG data
// URL. Stored (uncompressed) deflate keeps the encoder tiny; the demo only needs a handful.

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  // Indexed: iterating a megabyte of pixels with for-of is several times slower on the phone's engine.
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function adler32(bytes: Uint8Array): number {
  let a = 1
  let b = 0
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]!) % 65521
    b = (b + a) % 65521
  }
  return ((b << 16) | a) >>> 0
}

const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]

/** The parts end to end. Typed arrays throughout: spreading a megabyte of pixels into plain arrays took most of a second. */
function concat(parts: readonly (Uint8Array | readonly number[])[]): Uint8Array {
  let length = 0
  for (const p of parts) length += p.length
  const out = new Uint8Array(length)
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const body = new Uint8Array(4 + data.length)
  for (let i = 0; i < 4; i++) body[i] = type.charCodeAt(i)
  body.set(data, 4)
  return concat([u32(data.length), body, u32(crc32(body))])
}

function zlibStored(raw: Uint8Array): Uint8Array {
  const parts: (Uint8Array | number[])[] = [[0x78, 0x01]]
  for (let at = 0; at < raw.length || at === 0; at += 65535) {
    const piece = raw.subarray(at, at + 65535)
    const last = at + 65535 >= raw.length
    parts.push([last ? 1 : 0, piece.length & 255, piece.length >>> 8, ~piece.length & 255, (~piece.length >>> 8) & 255], piece)
    if (last) break
  }
  parts.push(u32(adler32(raw)))
  return concat(parts)
}

function base64(bytes: Uint8Array): string {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  // In pieces: one string grown a character group at a time is slow at this size.
  const pieces: string[] = []
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    out += abc[(n >> 18) & 63]! + abc[(n >> 12) & 63]! + (i + 1 < bytes.length ? abc[(n >> 6) & 63]! : '=') + (i + 2 < bytes.length ? abc[n & 63]! : '=')
    if (out.length >= 8192) {
      pieces.push(out)
      out = ''
    }
  }
  pieces.push(out)
  return pieces.join('')
}

type RGB = [number, number, number]

/** A width×height PNG: `from` top-left to `to` bottom-right, with pale bars like a page. */
export function demoPicture(width: number, height: number, from: RGB, to: RGB): string {
  const row = width * 3 + 1
  const raw = new Uint8Array(row * height)
  const bands = [0.3, 0.45, 0.6]
  for (let y = 0; y < height; y++) {
    raw[y * row] = 0
    // A header strip and three content bars, so it reads as a screen: decided once a row.
    const strip = y > height * 0.08 && y < height * 0.16
    const band = bands.some((b) => y > height * b && y < height * (b + 0.07))
    const bandEnd = width * (0.55 + (y % 3) * 0.1)
    for (let x = 0; x < width; x++) {
      const t = (x / width + y / height) / 2
      const bar = strip || (band && x > width * 0.08 && x < bandEnd)
      for (let c = 0; c < 3; c++) {
        const v = from[c]! + (to[c]! - from[c]!) * t
        raw[y * row + 1 + x * 3 + c] = Math.round(bar ? v + (255 - v) * 0.55 : v)
      }
    }
  }
  const header = new Uint8Array([...u32(width), ...u32(height), 8, 2, 0, 0, 0])
  const png = concat([[137, 80, 78, 71, 13, 10, 26, 10], chunk('IHDR', header), chunk('IDAT', zlibStored(raw)), chunk('IEND', new Uint8Array())])
  return base64(png)
}
