import { describe, expect, test } from 'bun:test'
import { ICON_PIXEL, PIXEL_ICONS, pixelRuns } from './pixel'

describe('pixel icons', () => {
  test('every grid is rectangular', () => {
    for (const [name, rows] of Object.entries(PIXEL_ICONS)) {
      expect(new Set(rows.map((r) => r.length)).size, name).toBe(1)
    }
  })

  test('runs cover exactly the lit cells', () => {
    for (const rows of Object.values(PIXEL_ICONS)) {
      const lit = rows.flatMap((r, y) => [...r].flatMap((c, x) => (c === '#' ? [`${x},${y}`] : [])))
      const fromRuns = pixelRuns(rows).flatMap(({ x, y, w }) => Array.from({ length: w }, (_, i) => `${x + i},${y}`))
      expect(fromRuns.sort()).toEqual(lit.sort())
    }
  })

  test('the tick and cross match the desktop marks', () => {
    expect(PIXEL_ICONS.check).toEqual(['......#', '.....#.', '#...#..', '.#.#...', '..#....'])
    expect(PIXEL_ICONS.cross).toEqual(['#...#', '.#.#.', '..#..', '.#.#.', '#...#'])
  })

  test('every mapped icon names a real grid', () => {
    for (const name of Object.values(ICON_PIXEL)) expect(PIXEL_ICONS[name!]).toBeDefined()
  })
})
