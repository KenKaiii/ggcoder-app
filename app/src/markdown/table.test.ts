import { describe, expect, test } from 'bun:test'
import { cellMark, COLUMN_MAX, COLUMN_MIN, isComparisonTable, tableLayout } from './table'

describe('table layout', () => {
  test('columns fit their longest cell, clamped', () => {
    const rows = [
      ['Name', 'Notes'],
      ['a', 'x'.repeat(100)],
      ['**bold name**', 'short'],
    ]
    const { widths, columns } = tableLayout(rows, 7)
    expect(columns).toBe(2)
    expect(widths[0]).toBe(Math.round(9 * 7 + 20))
    expect(widths[1]).toBe(COLUMN_MAX)
    expect(tableLayout([['a'], ['b']], 7).widths[0]).toBe(COLUMN_MIN)
  })

  test('ragged rows take the widest row', () => {
    expect(tableLayout([['a', 'b'], ['c', 'd', 'e']], 7).columns).toBe(3)
  })

  test('a comparison has three or more columns of ✓ and —', () => {
    expect(isComparisonTable(['', 'Web', 'App'], [['Sync', '✓', '—']])).toBe(true)
    expect(isComparisonTable(['', 'Web'], [['Sync', '✓']])).toBe(false)
    expect(isComparisonTable(['', 'Web', 'App'], [['Sync', '✓', 'soon']])).toBe(false)
    expect(tableLayout([['Feature', 'Web', 'App'], ['Sync', '✓', '—']], 7).comparison).toBe(true)
    expect([cellMark('✓'), cellMark('—'), cellMark('x')]).toEqual(['yes', 'no', null])
  })
})
