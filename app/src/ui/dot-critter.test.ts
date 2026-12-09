import { describe, expect, test } from 'bun:test'
import type { PlayCritter, PlayCritterBody, PlayCritterEars, PlayCritterEyes } from '../wire/protocol'
import { dotFrame, dotGrid, eyesFor, GRID, motionFor, placeDots, shine, spriteFor, toneColor, type CritterMood } from './dot-critter'

const BODIES: PlayCritterBody[] = ['wide', 'round', 'tall', 'diamond', 'gem']
const EARS: PlayCritterEars[] = ['cat', 'round', 'horn', 'antenna', 'none']
const EYES: PlayCritterEyes[] = ['normal', 'close', 'big', 'wide']
const MOODS: CritterMood[] = ['idle', 'working', 'needs', 'done', 'failed', 'asleep']
const pip: PlayCritter = { body: 'round', ears: 'none', eyes: 'normal', tint: 'sky' }

describe('sprites (the desktop dot-critter.test.ts)', () => {
  test('keeps every critter off the grid edge, so a bob or hop is never clipped', () => {
    for (const body of BODIES)
      for (const ears of EARS) {
        const s = spriteFor({ body, ears })
        for (let i = 0; i < GRID; i++) {
          expect(s[i]).toBe(0)
          expect(s[i * GRID]).toBe(0)
          expect(s[i * GRID + GRID - 1]).toBe(0)
        }
      }
  })

  test('is symmetric, ears included, bar the leaning antenna', () => {
    for (const body of BODIES)
      for (const ears of EARS.filter((e) => e !== 'antenna')) {
        const s = spriteFor({ body, ears })
        for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID / 2; x++) expect(s[y * GRID + x]).toBe(s[y * GRID + GRID - 1 - x]!)
      }
  })

  test('sets both eyes inside the body, a dot in from its edge', () => {
    for (const body of BODIES)
      for (const ears of EARS)
        for (const eyes of EYES) {
          const c = { body, ears, eyes, tint: 'sky' } as const
          const s = spriteFor(c)
          const e = eyesFor(c)
          for (let y = e.row; y < e.row + e.h; y++)
            for (const x0 of [e.left, e.left + e.w + e.gap]) for (let x = x0 - 1; x <= x0 + e.w; x++) expect(s[y * GRID + x]).toBe(1)
        }
  })
})

describe('frames', () => {
  test('a still frame is the same at any time, and cached', () => {
    expect(dotFrame(pip, 64, 'idle', 3.7, true)).toEqual(dotGrid(pip, 64))
    expect(dotGrid(pip, 64)).toBe(dotGrid(pip, 64))
  })

  test('big faces get a bead highlight per dot and a catchlight in each eye; small ones neither', () => {
    const big = dotGrid(pip, 64)
    const small = dotGrid(pip, 20)
    expect(big.length).toBeGreaterThan(small.length * 2)
    expect(big.filter((d) => d.tone === 1.7)).toHaveLength(2)
    // Small: one even dot per lit cell, nothing on top.
    expect(new Set(small.map((d) => d.r)).size).toBe(1)
  })

  test('it moves: it hops when it needs you, and blinks at rest', () => {
    const top = (f: ReturnType<typeof dotGrid>) => Math.min(...f.map((d) => d.y))
    expect(top(dotFrame(pip, 64, 'needs', 1.32, false))).toBeLessThan(top(dotFrame(pip, 64, 'needs', 0, false)))
    // The plain idle habit blinks 88% into its seven-second cycle: the eyes close to a line, so more dots light.
    expect(dotFrame(pip, 20, 'idle', 6.16, false).length).toBeGreaterThan(dotFrame(pip, 20, 'idle', 0.5, false).length)
  })

  test('each mood moves its light its own way', () => {
    for (const mood of MOODS) {
      const at = (tm: number) => Array.from({ length: 64 }, (_, i) => shine(mood, i % 8, Math.floor(i / 8), 8, tm, false).toFixed(2)).join()
      expect(new Set([0, 0.7, 1.4, 2.1, 2.8].map(at)).size).toBeGreaterThan(1)
    }
  })

  test('each seed keeps its own habit and timing', () => {
    expect(motionFor('launch')).toEqual(motionFor('launch'))
    expect(motionFor('launch').speed).toBeGreaterThanOrEqual(0.82)
    expect(motionFor('launch').speed).toBeLessThanOrEqual(1.18)
  })

  test('brightness is colour: deeper below 1, toward white above', () => {
    expect(toneColor('#5aa9ff', 1)).toBe(0x5aa9ff)
    expect(toneColor('#5aa9ff', 0.5)).toBe(0x2d5580)
    expect(toneColor('#5aa9ff', 1.7) & 0xff).toBe(255)
    expect((toneColor('#5aa9ff', 1.7) >> 16) & 0xff).toBeGreaterThan(0x5a)
  })
})

describe('placeDots', () => {
  // Regression: faces drew 1.4× their box, so ears, sides and hops were cut off by whatever held them.
  test('every circle of every face, in every mood, frame and hop, stays inside its box', () => {
    for (const size of [16, 24, 36, 52, 100])
      for (const body of BODIES)
        for (const ears of EARS)
          for (const eyes of EYES.slice(0, 3))
            for (const mood of MOODS) {
              const c = { body, ears, eyes, tint: 'sky' as const }
              for (let t = 0; t < 8; t += 0.3)
                for (const variant of [0, 2]) {
                  const placed = placeDots(dotFrame(c, size, mood, t, false, { variant, phase: 0, speed: 1 }), size, '#5aa9ff')
                  for (let i = 0; i < placed.length; i += 4) {
                    const [x, y, r] = [placed[i]!, placed[i + 1]!, placed[i + 2]!]
                    if (x - r < -0.001 || x + r > size + 0.001 || y - r < -0.001 || y + r > size + 0.001)
                      throw new Error(`${body}/${ears}/${eyes} ${mood} at ${size}pt, t ${t}: circle at ${x.toFixed(1)},${y.toFixed(1)} r ${r.toFixed(1)}`)
                  }
                }
            }
  })
})

import { monoWidth } from './mono-width'

describe('monoWidth', () => {
  test("is the longest line's width, so sideways scrollers can scroll the whole of it", () => {
    expect(monoWidth('ab\nabcd\n', 13)).toBe(Math.ceil(4 * (1200 / 2048) * 0.92 * 13))
    expect(monoWidth('', 13)).toBe(0)
  })
})
