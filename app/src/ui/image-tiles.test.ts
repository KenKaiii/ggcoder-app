import { expect, test } from 'bun:test'
import { GRID_MAX, imageTiles, SINGLE_MAX } from './image-tiles'

test('a tall phone screenshot keeps its shape, inside the row', () => {
  const [tile] = imageTiles([{ width: 1206, height: 2622 }], 360, 8)
  expect(tile!.height).toBe(SINGLE_MAX)
  expect(tile!.width).toBe(Math.round((SINGLE_MAX * 1206) / 2622))
})

test('a wide image fills the column', () => {
  expect(imageTiles([{ width: 1600, height: 900 }], 320, 8)).toEqual([{ width: 320, height: 180 }])
})

test('several images go two to a line, none taller than the grid allows', () => {
  const tiles = imageTiles([{ width: 1206, height: 2622 }, { width: 800, height: 600 }, null], 328, 8)
  for (const t of tiles) {
    expect(t.width).toBeLessThanOrEqual(160)
    expect(t.height).toBeLessThanOrEqual(GRID_MAX)
  }
  expect(tiles[1]).toEqual({ width: 160, height: 120 })
  expect(tiles[2]).toEqual({ width: 160, height: 120 })
})
