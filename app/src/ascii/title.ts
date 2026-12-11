// A screen's title in the dissolve's lettering (Home's CHANNELS): one word
// condensing out of dust on the left edge, cropped to the columns it fills,
// then now and again crumbling and forming again.
import { clipAt, type Clip } from './splash'
import { bannerTimeline, dissolve, dissolveIntro } from './vendor/ascii-rest/dissolve'

/** The word's letters with a blank row above and below. */
export const TITLE_ROWS = 7
/** Room per letter the lettering is set in before it's cropped, so every title's letters match. */
const ROOM_PER_LETTER = 70 / 8
/** The widest title's columns: every title is set at the size this one fits, so they all match. */
export const TITLE_MAX_COLS = 90
/** Seconds the formed word rests before it re-forms. */
export const TITLE_HOLD_S = 7
/** The longest step the letters take at once, so a late tick doesn't jump them. */
const MAX_STEP_S = 0.1

export interface AsciiTitle {
  /** Columns the formed word fills. */
  cols: number
  /** The formed word, as it rests (and as Reduce Motion shows it). */
  still: string
  /** Seconds it takes to form out of nothing. */
  seconds: number
  /** The frame `elapsed` seconds into forming, and whether it has formed. */
  at(elapsed: number): { text: string; done: boolean }
  /** Plays on: forms, rests TITLE_HOLD_S, re-forms. `slept` is the real seconds since the last step; `restLeft` how long nothing moves. */
  step(slept: number): { text: string; restLeft: number }
}

/** Each word's lettering, built once: a screen's title is drawn again every time the screen opens. */
const built = new Map<string, { intro: Clip; reform: Clip }>()
const BUILT_MAX = 32

function lettering(word: string): { intro: Clip; reform: Clip } {
  const hit = built.get(word)
  if (hit) return hit
  const room = Math.ceil(Array.from(word).length * ROOM_PER_LETTER)
  const intro = dissolveIntro({ words: [word], cols: room, rows: TITLE_ROWS, align: 'start' })
  const reform: Clip = { frame: dissolve({ words: [word, word], cols: room, rows: TITLE_ROWS, align: 'start' }), ...bannerTimeline(word, word) }
  if (built.size >= BUILT_MAX) built.clear()
  built.set(word, { intro, reform })
  return { intro, reform }
}

export function asciiTitle(word: string): AsciiTitle {
  const { intro, reform } = lettering(word)
  const formed = intro.frame(intro.end)
  const cols = Math.max(1, ...formed.split('\n').map((l) => l.trimEnd().length))
  const crop = (text: string) => text.split('\n').map((l) => Array.from(l).slice(0, cols).join('').padEnd(cols)).join('\n')
  const play = (clip: Clip, elapsed: number) => {
    const { text, done } = clipAt(clip, elapsed, clip.end - clip.start)
    return { text: crop(text), done }
  }
  let clip: Clip = intro
  let clock = 0
  let rest = -1
  let text = play(intro, 0).text
  return {
    cols,
    still: crop(formed),
    seconds: intro.end - intro.start,
    at: (elapsed) => play(intro, elapsed),
    step(slept) {
      if (rest < 0) {
        clock += Math.min(MAX_STEP_S, Math.max(0, slept))
        const at = play(clip, clock)
        text = at.text
        if (at.done) rest = TITLE_HOLD_S
      } else {
        rest -= Math.max(0, slept)
        if (rest <= 0) {
          clip = reform
          clock = 0
          rest = -1
        }
      }
      return { text, restLeft: Math.max(0, rest) }
    },
  }
}
