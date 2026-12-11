import { describe, expect, test } from 'bun:test'
import { withLeaving, type Kept } from './leaving'

const e = (key: string) => ({ key, item: key })
const keys = (list: Kept<string>[]) => list.map((k) => `${k.key}${k.present ? '' : '-'}`)

describe('withLeaving', () => {
  test('an entry that leaves stays where it was until it expires', () => {
    const one = withLeaving([], [e('a'), e('b'), e('c')], new Set())
    expect(keys(one)).toEqual(['a', 'b', 'c'])
    const two = withLeaving(one, [e('a'), e('c')], new Set())
    expect(keys(two)).toEqual(['a', 'b-', 'c'])
    expect(keys(withLeaving(two, [e('a'), e('c')], new Set(['b'])))).toEqual(['a', 'c'])
  })

  test('the first entry leaving stays first, and one that comes back is present again', () => {
    const two = withLeaving(withLeaving([], [e('a'), e('b')], new Set()), [e('b')], new Set())
    expect(keys(two)).toEqual(['a-', 'b'])
    expect(keys(withLeaving(two, [e('a'), e('b')], new Set()))).toEqual(['a', 'b'])
  })

  test('new entries arrive in order beside one that is leaving', () => {
    const one = withLeaving([], [e('a'), e('b')], new Set())
    expect(keys(withLeaving(one, [e('b'), e('c')], new Set()))).toEqual(['a-', 'b', 'c'])
  })
})
