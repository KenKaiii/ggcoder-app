import { describe, expect, test } from 'bun:test'
import type { PlayCritter, PlayCritterBody, PlayCritterEars, PlayCritterEyes } from '../wire/protocol'
import { dotFrame, dotGrid, eyesFor, faceCanvas, GRID, motionFor, PART, partsFor, placeDots, pose, REST_POSE, shine, spriteFor, toneColor, type CritterMood, type CritterMotion } from './dot-critter'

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
    const highest = Math.min(...Array.from({ length: 240 }, (_, i) => top(dotFrame(pip, 64, 'needs', i / 10, false))))
    expect(highest).toBeLessThan(top(dotGrid(pip, 64, 'needs')) - 3)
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
  // Regression: faces drew 1.4× their box, so ears and sides were cut off by whatever held them.
  test('every circle of every face at rest, in every mood, stays inside its box', () => {
    for (const size of [16, 24, 36, 52, 100])
      for (const body of BODIES)
        for (const ears of EARS)
          for (const mood of MOODS) {
            const placed = placeDots(dotGrid({ body, ears, eyes: 'normal', tint: 'sky' }, size, mood), size, '#5aa9ff')
            for (let i = 0; i < placed.length; i += 4) {
              const [x, y, r] = [placed[i]!, placed[i + 1]!, placed[i + 2]!]
              expect(x - r).toBeGreaterThanOrEqual(-0.001)
              expect(x + r).toBeLessThanOrEqual(size + 0.001)
              expect(y - r).toBeGreaterThanOrEqual(-0.001)
              expect(y + r).toBeLessThanOrEqual(size + 0.001)
            }
          }
  })

  // The desktop's leaps and squashes reach past the box: the canvas is the box plus that reach, so none is cut off.
  test('every circle of every face, in every mood, frame, gait and leap, stays inside its canvas', () => {
    for (const size of [16, 36, 100])
      for (const body of BODIES)
        for (const ears of EARS)
          for (const eyes of EYES.slice(0, 1))
            for (const mood of MOODS) {
              const c = { body, ears, eyes, tint: 'sky' as const }
              const cv = faceCanvas(size)
              for (let t = 0; t < 16; t += 0.17)
                for (const variant of [0, 1, 2]) {
                  const placed = placeDots(dotFrame(c, size, mood, t, false, { variant, phase: variant * 3.3, speed: 1 }), size, '#5aa9ff', cv.left, cv.top)
                  for (let i = 0; i < placed.length; i += 4) {
                    const [x, y, r] = [placed[i]!, placed[i + 1]!, placed[i + 2]!]
                    if (x - r < -0.001 || x + r > cv.width + 0.001 || y - r < -0.001 || y + r > cv.height + 0.001)
                      throw new Error(`${body}/${ears}/${eyes} ${mood} at ${size}pt, t ${t}: circle at ${x.toFixed(1)},${y.toFixed(1)} r ${r.toFixed(1)}`)
                  }
                }
            }
  })
})

describe('pose (the desktop dot-critter.test.ts)', () => {
  /** Every frame of `secs` at 60fps for one critter's motion. */
  const frames = (mood: CritterMood, m: CritterMotion, secs: number) => Array.from({ length: Math.round(secs * 60) }, (_, i) => pose(mood, i / 60, false, m))
  const seeds = ['fern', 'pip', 'moss', 'juno', 'rook', 'wren', 'kit', 'bo', 'ash', 'lux', 'oak', 'ivy'].map(motionFor)

  test('marches while working: one foot up at a time, the body riding each step', () => {
    const march = seeds.find((m) => m.variant % 3 === 0)!
    const all = frames('working', march, 9)
    expect(all.some((f) => f.footL < -1 && f.footR === 0 && f.lift < -0.5)).toBe(true)
    expect(all.some((f) => f.footR < -1 && f.footL === 0)).toBe(true)
    // Now and then it stops for a beat.
    expect(all.some((f) => f === REST_POSE)).toBe(true)
  })

  test('crouches before it hops when it needs you, then squashes as it lands', () => {
    for (const m of seeds.slice(0, 4)) {
      const all = frames('needs', m, 24)
      const top = all.reduce((best, f, i) => (f.lift < all[best]!.lift ? i : best), 0)
      expect(all[top]!.lift).toBeLessThan(-3)
      expect(all.slice(Math.max(0, top - 20), top).some((f) => f.lift === 0 && f.sy < 0.95 && f.sx > 1)).toBe(true)
      expect(all.slice(top, top + 30).some((f) => f.sy < 0.92)).toBe(true)
      expect(all.some((f) => f.ears > 0.5)).toBe(true)
    }
  })

  test('leaps higher when done than its hops when asking', () => {
    const low = (mood: CritterMood) => Math.min(...seeds.flatMap((m) => frames(mood, m, 15).map((f) => f.lift)))
    expect(low('done')).toBeLessThan(low('needs') - 1)
  })

  test('holds still under reduced motion and when failed', () => {
    expect(pose('done', 0.8, true)).toEqual(REST_POSE)
    expect(pose('failed', 0.8, false)).toEqual(REST_POSE)
  })

  test('splits a critter into feet, body and ears', () => {
    const c = { body: 'round', ears: 'cat' } as const
    const parts = partsFor(c)
    const sprite = spriteFor(c)
    const bare = spriteFor({ body: 'round', ears: 'none' })
    const seen = new Set<number>()
    for (let i = 0; i < GRID * GRID; i++) {
      if (!sprite[i]) continue
      seen.add(parts[i]!)
      if (!bare[i]) expect(parts[i]).toBe(PART.ears)
    }
    expect([...seen].sort()).toEqual([PART.body, PART.ears, PART.footL, PART.footR])
  })
})

import { monoWidth } from './mono-width'

describe('monoWidth', () => {
  test("is the longest line's width, so sideways scrollers can scroll the whole of it", () => {
    expect(monoWidth('ab\nabcd\n', 13)).toBe(Math.ceil(4 * (1200 / 2048) * 0.92 * 13))
    expect(monoWidth('', 13)).toBe(0)
  })
})
