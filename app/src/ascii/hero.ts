// An empty thread's hero (desktop AsciiHero): a phrase in the dissolve's
// lettering, on two lines so it reads at phone width, changing to the next
// phrase grain by grain.
import { clipAt, type Clip } from './splash'
import { bannerTimeline, dissolve } from './vendor/ascii-rest/dissolve'

/** A coding thread's phrases (desktop HERO_PHRASES). */
export const HERO_PHRASES = ["LET'S HAVE SOME FUN", "LET'S MAKE SOME MONEY", "LET'S SHIP SOMETHING", "LET'S BREAK NOTHING"] as const

/** A chat's phrases: talk, not code (desktop CHAT_PHRASES). */
export const CHAT_PHRASES = ["WHAT'S ON YOUR MIND", 'ASK ME ANYTHING', "LET'S FIGURE IT OUT", "LET'S TALK IT THROUGH"] as const

/** Wide enough that every phrase's longer line letters at full size, so all phrases match. */
export const HERO_COLS = 130
/** Each line's rows: its letters, with a blank row above and below. Odd, so a crossbar (E, H) lands mid-row, not split thin across two. */
export const HERO_ROWS = 9
/** Seconds a formed phrase rests before the next one. */
export const HERO_HOLD_S = 3.2

/** The phrase on two lines as even as its words allow (the first takes the extra). */
export function heroLines(phrase: string): [string, string] {
  const words = phrase.trim().split(/\s+/)
  if (words.length < 2) return [words[0] ?? '', '']
  let best: [string, string] = [phrase, '']
  let worst = Infinity
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ')
    const b = words.slice(i).join(' ')
    const longer = Math.max(a.length, b.length)
    if (longer < worst || (longer === worst && a.length >= b.length)) {
      best = [a, b]
      worst = longer
    }
  }
  return best
}

export interface HeroChange {
  /** Both lines' text `elapsed` seconds in, and whether the change is over. */
  at(elapsed: number): { text: string; done: boolean }
  /** How long the change takes, in seconds. */
  seconds: number
}

const lineClip = (from: string, to: string): Clip => ({
  frame: dissolve({ words: [from || ' ', to || ' '], cols: HERO_COLS, rows: HERO_ROWS }),
  ...bannerTimeline(from || ' ', to || ' '),
})

/** From one phrase (or nothing, at the start) to the next: both lines move together and land together. */
export function heroChange(from: string | null, to: string): HeroChange {
  const a = from ? heroLines(from) : (['', ''] as const)
  const b = heroLines(to)
  const clips = [lineClip(a[0], b[0]), lineClip(a[1], b[1])]
  const seconds = Math.max(...clips.map((c) => c.end - c.start))
  return {
    seconds,
    at: (elapsed) => {
      const parts = clips.map((c) => clipAt(c, elapsed, seconds))
      return { text: parts.map((p) => p.text).join('\n'), done: parts.every((p) => p.done) }
    },
  }
}

/** The formed phrase, as it rests (and as Reduce Motion shows it). */
export const heroStill = (phrase: string): string => heroChange(null, phrase).at(Infinity).text

const SOLID = '░▒▓█'

/**
 * Where a critter stands on the phrase: over the first line's last letter, as a column (its middle) and
 * the row its feet rest on (the letter's top). Null with nothing solid to stand on.
 */
export function heroPerch(text: string): { col: number; row: number } | null {
  const rows = text.split('\n').slice(0, HERO_ROWS)
  const solid = (c: number) => rows.some((r) => SOLID.includes(r[c] ?? ' '))
  let right = HERO_COLS - 1
  while (right >= 0 && !solid(right)) right--
  if (right < 0) return null
  let left = right
  while (left > 0 && solid(left - 1)) left--
  let row = rows.length
  for (let c = left; c <= right; c++) for (let r = 0; r < row; r++) if (SOLID.includes(rows[r]?.[c] ?? ' ')) row = r
  return { col: (left + right) / 2, row }
}

/** The longest step the letters take at once, so a late tick doesn't jump them. */
const MAX_STEP_S = 0.1

/**
 * The phrases in turn from `first`: each forms (the first out of nothing), rests HERO_HOLD_S, then
 * changes to the next. `step` takes the real seconds since the last step; `restLeft` says how long
 * nothing will move (0 while letters move).
 */
export function heroPlayer(phrases: readonly string[], first: number) {
  const n = Math.max(1, phrases.length)
  let i = first % n
  let change = heroChange(null, phrases[i] ?? '')
  let clock = 0
  let rest = -1
  let text = change.at(0).text
  return {
    step(slept: number): { text: string; index: number; restLeft: number } {
      if (rest < 0) {
        clock += Math.min(MAX_STEP_S, Math.max(0, slept))
        const at = change.at(clock)
        text = at.text
        if (at.done) rest = HERO_HOLD_S
      } else {
        rest -= Math.max(0, slept)
        if (rest <= 0) {
          const from = phrases[i] ?? ''
          i = (i + 1) % n
          change = heroChange(from, phrases[i] ?? '')
          clock = 0
          rest = -1
        }
      }
      return { text, index: i, restLeft: Math.max(0, rest) }
    },
  }
}
