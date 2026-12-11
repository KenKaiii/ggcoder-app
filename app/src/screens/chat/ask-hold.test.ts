import { describe, expect, test } from 'bun:test'
import { askHeld, askHoldKey, askReleasedAt, holdAsk, holdOutlived, releaseAsk } from './ask-hold'

describe('ask hold', () => {
  test('a held answer card is let go once, with when', () => {
    const key = askHoldKey('s1', 7)
    expect(askHeld(key)).toBe(false)
    holdAsk(key)
    expect(askHeld(key)).toBe(true)
    expect(askHeld(askHoldKey('s2', 7))).toBe(false)
    releaseAsk(key, 1000)
    expect(askHeld(key)).toBe(false)
    expect(askReleasedAt(key)).toBe(1000)
    releaseAsk(key, 2000)
    expect(askReleasedAt(key)).toBe(1000)
  })
})

describe('hold outlived', () => {
  test('a held card goes back when the box moves straight on to another question', () => {
    const a = askHoldKey('s1', 1)
    const b = askHoldKey('s1', 2)
    expect(holdOutlived(a, a, true)).toBe(false)
    expect(holdOutlived(a, null, false)).toBe(false)
    expect(holdOutlived(a, b, true)).toBe(true)
    expect(holdOutlived(a, null, true)).toBe(true)
    expect(holdOutlived(null, b, true)).toBe(false)
  })
})
