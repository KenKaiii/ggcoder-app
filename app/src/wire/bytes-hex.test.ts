import { describe, expect, test } from 'bun:test'
import { fromHex, toHex } from './bytes'

describe('hex codec', () => {
  test('round-trips every byte value', () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i)
    expect(fromHex(toHex(all))).toEqual(all)
    expect(toHex(Uint8Array.from([0, 15, 16, 255]))).toBe('000f10ff')
  })

  test('decodes upper and lower case, and keeps parseInt behaviour on odd input', () => {
    expect(Array.from(fromHex('0aFf'))).toEqual([10, 255])
    expect(Array.from(fromHex('1g'))).toEqual([parseInt('1g', 16)])
    expect(Array.from(fromHex('zz'))).toEqual([0])
  })
})
