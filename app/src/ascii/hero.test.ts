import { describe, expect, test } from 'bun:test'
import { dissolve } from './vendor/ascii-rest/dissolve'
import { CHAT_PHRASES, HERO_COLS, HERO_HOLD_S, HERO_PHRASES, HERO_ROWS, heroChange, heroLines, heroPerch, heroPlayer, heroStill } from './hero'

const ALL = [...HERO_PHRASES, ...CHAT_PHRASES]
const lines = (s: string) => s.split('\n')
const ink = (s: string) => s.replace(/\s/g, '').length

describe('empty thread hero', () => {
  test('phrases split into two even lines, words whole', () => {
    expect(heroLines("LET'S SHIP SOMETHING")).toEqual(["LET'S SHIP", 'SOMETHING'])
    expect(heroLines('ASK ME ANYTHING')).toEqual(['ASK ME', 'ANYTHING'])
    expect(heroLines("LET'S BREAK NOTHING")).toEqual(["LET'S BREAK", 'NOTHING'])
    expect(heroLines('HELLO')).toEqual(['HELLO', ''])
    for (const p of ALL) expect(heroLines(p).join(' ')).toBe(p)
  })

  test('every phrase rests on the same grid, its letters full size', () => {
    const width = (text: string) => {
      const xs = lines(text).flatMap((r) => [...r].map((c, i) => (c === ' ' ? -1 : i)).filter((i) => i >= 0))
      return Math.max(...xs) - Math.min(...xs)
    }
    for (const p of ALL) {
      const still = lines(heroStill(p))
      expect(still.length).toBe(HERO_ROWS * 2)
      for (const l of still) expect([...l].length).toBe(HERO_COLS)
      // A line too long for the grid would shrink its letters: each is as wide as on a roomy grid.
      for (const line of heroLines(p)) expect(width(dissolve({ words: [line], cols: HERO_COLS, rows: HERO_ROWS })(0))).toBe(width(dissolve({ words: [line], cols: 400, rows: HERO_ROWS })(0)))
    }
  })

  test('crossbars stay solid (E and H read as E and H)', () => {
    const middle = lines(heroStill('HE'))[Math.floor(HERO_ROWS / 2)]!
    expect(middle.replace(/[^░▒▓█]/g, '').length).toBeGreaterThan(8)
  })

  test('the first phrase condenses from nothing, and a change lands on the next phrase', () => {
    const intro = heroChange(null, HERO_PHRASES[0])
    expect(ink(intro.at(0).text)).toBeLessThan(ink(heroStill(HERO_PHRASES[0])) / 4)
    expect(intro.at(intro.seconds).done).toBe(true)
    const next = heroChange(HERO_PHRASES[0], HERO_PHRASES[1])
    expect(next.at(0).text).toBe(heroStill(HERO_PHRASES[0]))
    expect(next.at(next.seconds)).toEqual({ text: heroStill(HERO_PHRASES[1]), done: true })
    expect(next.at(next.seconds / 2).done).toBe(false)
  })

  test('a critter perches on the first line’s last letter', () => {
    const perch = heroPerch(heroStill("LET'S SHIP SOMETHING"))!
    expect(perch.row).toBe(1)
    // P is the last letter of LET'S SHIP: right of centre.
    expect(perch.col).toBeGreaterThan(HERO_COLS / 2)
    expect(heroPerch(heroChange(null, 'GO').at(0).text)).toBeNull()
  })
})

describe('hero player', () => {
  test('forms the first phrase, rests, then changes to the next, even across one long sleep', () => {
    const player = heroPlayer(HERO_PHRASES, 2)
    let s = player.step(0)
    expect(s.index).toBe(2)
    for (let k = 0; k < 400 && s.restLeft === 0; k++) s = player.step(0.05)
    expect(s.text).toBe(heroStill(HERO_PHRASES[2]))
    expect(s.restLeft).toBeCloseTo(HERO_HOLD_S)
    // Nothing moves while it rests, so the hero sleeps through it in one go.
    s = player.step(s.restLeft)
    expect(s.index).toBe(3)
    for (let k = 0; k < 400 && s.restLeft === 0; k++) s = player.step(0.05)
    expect(s.text).toBe(heroStill(HERO_PHRASES[3]))
    s = player.step(HERO_HOLD_S)
    expect(s.index).toBe(0)
  })

  test('a late tick moves the letters no more than a short step', () => {
    const player = heroPlayer(HERO_PHRASES, 0)
    const late = player.step(5)
    expect(late.restLeft).toBe(0)
    expect(late.text).not.toBe(heroStill(HERO_PHRASES[0]))
  })
})
