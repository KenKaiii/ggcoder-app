import { describe, expect, test } from 'bun:test'
import { createAsciiHeat, heatRuns, solidShades, stepAsciiHeat, stillWarm, wordCooling } from './heat'
import { asciiTitle } from './title'
import { contrast, palettes } from '../theme/tokens'
import { clipAt, splashFrames, SPLASH_COLS, SPLASH_IN_S, SPLASH_OUT_S, SPLASH_ROWS } from './splash'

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

  test('every frame keeps the grid size', () => {
    for (const text of [f.in.frame(f.in.start), f.settled, f.out.frame(f.out.end)]) {
      expect(lines(text).length).toBe(SPLASH_ROWS)
      for (const l of lines(text)) expect([...l].length).toBe(SPLASH_COLS)
    }
  })

  const ink = (s: string) => s.replace(/\s/g, '').length
  test('GG condenses out of dust and dissolves back to nothing', () => {
    expect(ink(f.in.frame(f.in.start))).toBeLessThan(ink(f.settled))
    expect(f.settled.replace(/[\s]/g, '').length).toBeGreaterThan(20)
    expect(clipAt(f.in, SPLASH_IN_S, SPLASH_IN_S)).toEqual({ text: f.settled, done: true })
    const end = clipAt(f.out, SPLASH_OUT_S, SPLASH_OUT_S)
    expect(end.done).toBe(true)
    expect(end.text.trim()).toBe('')
  })

  test('the settled frame is symmetric enough to read as two letters', () => {
    const solid = lines(f.settled).map((l) => [...l].map((ch): number => (ch === ' ' ? 0 : 1)))
    const left = solid.flatMap((r) => r.slice(0, SPLASH_COLS / 2)).reduce((a, b) => a + b, 0)
    const right = solid.flatMap((r) => r.slice(SPLASH_COLS / 2)).reduce((a, b) => a + b, 0)
    expect(Math.abs(left - right) / Math.max(left, right)).toBeLessThan(0.25)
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
