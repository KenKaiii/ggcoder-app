import { describe, expect, test as it } from 'bun:test'
import { evenIndexes } from './chart-geometry'

describe('evenIndexes', () => {
  it('keeps every label when they fit', () => {
    expect(evenIndexes(4, 6)).toEqual([0, 1, 2, 3])
  })

  it('thins labels at one fixed stride so the gaps stay even', () => {
    expect(evenIndexes(7, 6)).toEqual([0, 2, 4, 6])
    expect(evenIndexes(20, 6)).toEqual([0, 4, 8, 12, 16])
  })
})
