import { expect, test } from 'bun:test'
import { KEY_SIZES, keyHit, MIN_HIT } from './key-sizes'

test('every key is at least 44pt to the finger', () => {
  for (const size of ['sm', 'md', 'lg'] as const) expect(keyHit(size)).toBeGreaterThanOrEqual(MIN_HIT)
})

test('the chat key looks smaller than its hit, and text stays legible', () => {
  expect(KEY_SIZES.sm.height).toBeLessThan(keyHit('sm'))
  for (const k of Object.values(KEY_SIZES)) expect(k.text).toBeGreaterThanOrEqual(13)
})
