import { describe, expect, test } from 'bun:test'
import type { PlayCritter } from '../wire/protocol'
import { dotGrid, dotsN, flattenPath } from './dot-critter'

const pip: PlayCritter = { body: 'round', ears: 'none', eyes: 'normal', tint: 'sky' }
const has = (g: ReturnType<typeof dotGrid>, x: number, y: number) => g.dots.some((d) => Math.abs(d.x - x) < 0.01 && Math.abs(d.y - y) < 0.01)

describe('flattenPath', () => {
  test('reads relative arcs, curves and implicit lines into closed polygons', () => {
    const [circle] = flattenPath('M2 5a3 3 0 1 0 6 0a3 3 0 1 0 -6 0Z')
    expect(circle!.closed).toBe(true)
    for (const [x, y] of circle!.pts) expect(Math.hypot(x - 5, y - 5)).toBeCloseTo(3, 5)
    const [tri] = flattenPath('M1 1 5 1 3 4Z')
    expect(tri!.pts).toEqual([
      [1, 1],
      [5, 1],
      [3, 4],
    ])
    const [gem] = flattenPath('M13.6 5.1c1.4-1 3.4-1 4.8 0l8.4 6H10.7v-2.5Z')
    expect(gem!.pts.at(-1)).toEqual([10.7, 8.6])
  })
})

describe('dotGrid', () => {
  test('quantises the body onto the grid and cuts the eyes out', () => {
    const g = dotGrid(pip, 36)
    const cell = 32 / dotsN(36)
    expect(dotsN(36)).toBe(14)
    expect(g.glow).toBe(false)
    expect(g.r).toBeCloseTo(cell * 0.38, 6)
    // The body's middle row is lit edge to edge, the corners are dark.
    expect(has(g, 6.5 * cell, 10.5 * cell)).toBe(true)
    expect(has(g, 0.5 * cell, 0.5 * cell)).toBe(false)
    // An eye: dark while it looks, lit again once it sleeps (its eye is a line).
    const eye = { x: (Math.round(12.4 / cell - 0.5) + 0.5) * cell, y: (Math.round(18.5 / cell - 1.5) + 0.5) * cell }
    expect(has(g, eye.x, eye.y)).toBe(false)
    expect(g.dots.every((d) => d.a > 0 && d.a <= 1)).toBe(true)
    expect(g.dots.length).toBeLessThanOrEqual(14 * 16)
  })

  test('ears add dots above the body; big faces glow', () => {
    const top = (g: ReturnType<typeof dotGrid>) => Math.min(...g.dots.map((d) => d.y))
    expect(top(dotGrid({ ...pip, ears: 'antenna' }, 36))).toBeLessThan(top(dotGrid(pip, 36)))
    expect(dotGrid(pip, 64).glow).toBe(true)
    expect(dotGrid(pip, 20).r).toBeCloseTo((32 / 12) * 0.5, 6)
  })

  test('moods change the face', () => {
    const idle = dotGrid(pip, 64)
    expect(dotGrid(pip, 64, 'failed').dots.length).toBeLessThan(idle.dots.length)
    const asleep = dotGrid(pip, 64, 'asleep')
    expect(Math.max(...asleep.dots.map((d) => d.a))).toBeLessThanOrEqual(0.5)
    expect(dotGrid(pip, 64)).toBe(idle)
  })
})
