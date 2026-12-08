import { describe, expect, test } from 'bun:test'
import { toBase64 } from '../wire/bytes'
import { dataUrlSize, imageSize } from './image-size'

const bytes = (...parts: (number[] | string)[]): Uint8Array =>
  Uint8Array.from(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)))

describe('image sizes from headers', () => {
  test('PNG, GIF and BMP', () => {
    const png = bytes([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13], 'IHDR', [0, 0, 3, 0x20, 0, 0, 1, 0x90])
    expect(imageSize(png)).toEqual({ width: 800, height: 400 })
    expect(imageSize(bytes('GIF89a', [0x40, 0x01, 0xf0, 0x00]))).toEqual({ width: 320, height: 240 })
    const bmp = new Uint8Array(26)
    bmp.set(bytes('BM'), 0)
    bmp.set([100, 0, 0, 0, 0x38, 0xff, 0xff, 0xff], 18)
    expect(imageSize(bmp)).toEqual({ width: 100, height: 200 })
  })

  test('JPEG: the first frame header past other segments', () => {
    const jpeg = bytes([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0x01, 0xe0, 0x02, 0x80, 3], new Array(20).fill(0))
    expect(imageSize(jpeg)).toEqual({ width: 640, height: 480 })
  })

  test('WebP, lossy and extended', () => {
    const vp8x = bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8X', [10, 0, 0, 0, 0, 0, 0, 0, 0x1f, 0x03, 0x00, 0xc7, 0x00, 0x00, 0, 0])
    expect(imageSize(vp8x)).toEqual({ width: 800, height: 200 })
    const vp8 = bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8 ', [0, 0, 0, 0, 0, 0, 0, 0x9d, 0x01, 0x2a, 0x80, 0x02, 0xe0, 0x01])
    expect(imageSize(vp8)).toEqual({ width: 640, height: 480 })
  })

  test('nothing for what it cannot read', () => {
    expect(imageSize(bytes('<svg'))).toBeNull()
    expect(dataUrlSize('https://example.com/a.png')).toBeNull()
  })

  test('from a data URL', () => {
    const png = bytes([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13], 'IHDR', [0, 0, 0, 10, 0, 0, 0, 20], new Array(40).fill(0))
    expect(dataUrlSize(`data:image/png;base64,${toBase64(png)}`)).toEqual({ width: 10, height: 20 })
  })
})
