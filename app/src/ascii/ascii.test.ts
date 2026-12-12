import { describe, expect, test } from 'bun:test'
import { createAsciiHeat, heatRuns, solidShades, stepAsciiHeat, stillWarm, wordCooling } from './heat'
import { asciiTitle } from './title'
import { contrast, palettes } from '../theme/tokens'
import { clipAt, splashAt, splashFrames, splashShimmer, SPLASH_SHIMMER_S, SPLASH_COLS, SPLASH_HOLD_S, SPLASH_IN_S, SPLASH_OUT_S, SPLASH_REVEAL_AT, SPLASH_ROWS } from './splash'
import { BEADS } from './boot-face'

describe('ASCII heat', () => {
  test('a cell that gets denser goes hot, then warm, then plain', () => {
    const s = createAsciiHeat()
    expect([...stepAsciiHeat(' . ', s, 0)]).toEqual([0, 0, 0])
    expect([...stepAsciiHeat(' █ ', s, 0.016)]).toEqual([0, 2, 0])
    expect([...stepAsciiHeat(' █ ', s, 0.4)]).toEqual([0, 1, 0])
    expect(stillWarm(s)).toBe(true)
    expect([...stepAsciiHeat(' █ ', s, 0.3)]).toEqual([0, 0, 0])
    expect(stillWarm(s)).toBe(false)
  })

  test('a lighter cell does not heat, and a new size starts cool', () => {
    const s = createAsciiHeat()
    stepAsciiHeat('█', s, 0)
    expect([...stepAsciiHeat('.', s, 0.01)]).toEqual([0])
    expect([...stepAsciiHeat('██', s, 0.01)]).toEqual([0, 0])
  })

  test('runs group one paint level each', () => {
    expect(heatRuns('ab cd', [0, 0, 2, 2, 1])).toEqual([
      { text: 'ab', level: 0 },
      { text: ' c', level: 2 },
      { text: 'd', level: 1 },
    ])
    expect(heatRuns('', [])).toEqual([])
  })

  test('a streamed word cools over the heat time', () => {
    expect(wordCooling(0, 900)).toBe(0)
    expect(wordCooling(450, 900)).toBeGreaterThan(0.8)
    expect(wordCooling(900, 900)).toBe(1)
    expect(wordCooling(2000, 900)).toBe(1)
  })
})

describe('splash', () => {
  const f = splashFrames()
  const lines = (s: string) => s.split('\n')
  const ink = (s: string) => s.replace(/\s/g, '').length

  test('every frame keeps the grid size', () => {
    for (const text of [f.in.frame(0), f.in.frame(0.4), f.settled, f.out.frame(0.5), f.out.frame(f.out.end)]) {
      expect(lines(text).length).toBe(SPLASH_ROWS)
      for (const l of lines(text)) expect([...l].length).toBe(SPLASH_COLS)
    }
  })

  test('the face condenses from dust into full beads and dissolves back to nothing', () => {
    expect(ink(f.in.frame(0))).toBeLessThan(BEADS.length / 2)
    expect([...f.settled].filter((ch) => ch === '●').length).toBe(BEADS.length)
    expect(ink(f.settled)).toBe(BEADS.length)
    expect(clipAt(f.in, SPLASH_IN_S, SPLASH_IN_S)).toEqual({ text: f.settled, done: true })
    expect(f.out.frame(f.out.end).trim()).toBe('')
  })

  test('the face reads as the icon: a solid block with two eyes', () => {
    const rows = lines(f.settled).map((r) => r.trim())
    expect(rows[1]).toBe('● ● ● ● ● ● ● ● ● ●')
    expect(rows[2]).toBe('● ●     ● ●     ● ●')
    expect(rows[3]).toBe(rows[2])
    expect(rows[6]).toBe(rows[1])
  })

  test('the face forms in full and holds a beat even when the app is ready at once', () => {
    expect(splashAt(f, 0.5, 0)).toMatchObject({ held: false, reveal: false, done: false })
    expect(splashAt(f, SPLASH_IN_S + 0.1, 0)).toMatchObject({ text: f.settled, held: true, done: false })
    const out = SPLASH_IN_S + SPLASH_HOLD_S
    expect(splashAt(f, out + 0.05, 0).held).toBe(false)
    expect(splashAt(f, out + SPLASH_OUT_S * SPLASH_REVEAL_AT - 0.01, 0).reveal).toBe(false)
    expect(splashAt(f, out + SPLASH_OUT_S * SPLASH_REVEAL_AT, 0).reveal).toBe(true)
    expect(splashAt(f, out + SPLASH_OUT_S, 0)).toMatchObject({ reveal: true, done: true })
  })

  test('a formed face waits for the app, then dissolves from when it is ready', () => {
    expect(splashAt(f, 5, null)).toEqual({ text: f.settled, held: true, reveal: false, done: false })
    expect(splashAt(f, 5, 5).done).toBe(false)
    expect(splashAt(f, 5 + SPLASH_OUT_S, 5).done).toBe(true)
  })

  test('the waiting shimmer sweeps across beads only, then loops', () => {
    const lit = (phase: number) => [...splashShimmer(phase * SPLASH_SHIMMER_S)].flatMap((level, i) => {
      if (!level) return []
      expect(f.settled[i]).toBe('●')
      return [i % (SPLASH_COLS + 1)]
    })
    expect(lit(0)).toHaveLength(0)
    expect(lit(0.37).length).toBeGreaterThan(0)
    expect(lit(0.63).length).toBeGreaterThan(0)
    expect(Math.max(...lit(0.37))).toBeLessThan(Math.min(...lit(0.63)))
    expect(lit(1.5)).toEqual(lit(0.5))
  })

  test('the blue logo stays legible on both launch backgrounds', () => {
    for (const c of Object.values(palettes)) {
      for (const ink of [c.splashInk, c.splashHot]) expect(contrast(ink, c.glass)).toBeGreaterThanOrEqual(3)
    }
  })

  test('beads count as denser shades, so a forming bead heats', () => {
    const s = createAsciiHeat()
    stepAsciiHeat('·', s, 0)
    expect([...stepAsciiHeat('•', s, 0.016)]).toEqual([2])
    expect([...stepAsciiHeat('●', s, 0.016)]).toEqual([2])
    expect([...stepAsciiHeat('•', s, 0.016)]).toEqual([2])
    expect([...stepAsciiHeat('•', s, 1)]).toEqual([0])
  })
})

describe('title shades', () => {
  test('solidShades sets letter bodies solid, lifts ░ edges one step, and leaves dust alone', () => {
    expect(solidShades(' .·░▒▓█\n')).toBe(' .·▒███\n')
  })

  test("the formed title's letter bodies are solid ink that holds 3:1 on either page", () => {
    const still = asciiTitle('CHANNELS').still
    const shown = solidShades(still)
    Array.from(still).forEach((ch, i) => { if ('▒▓█'.includes(ch)) expect(shown[i]).toBe('█') })
    for (const [c, ink] of [[palettes.light, palettes.light.text], [palettes.dark, palettes.dark.textSecondary]] as const)
      for (const page of [c.glass, c.panel]) expect(contrast(ink, page)).toBeGreaterThanOrEqual(3)
  })
})
