// The launch moment: GG condensing out of coral dust, then dissolving away
// (desktop BootSplash.tsx).
import { bannerTimeline, dissolve, dissolveIntro } from './vendor/ascii-rest/dissolve'
import type { Frame } from './vendor/ascii-rest/types'

export const SPLASH_WORD = 'GG'
export const SPLASH_COLS = 30
export const SPLASH_ROWS = 9
/** Seconds GG takes to condense. */
export const SPLASH_IN_S = 0.8
/** Seconds it takes to dissolve. */
export const SPLASH_OUT_S = 0.6

export interface Clip {
  frame: Frame
  start: number
  end: number
}

export function splashFrames(): { in: Clip; settled: string; out: Clip } {
  const intro = dissolveIntro({ words: [SPLASH_WORD], cols: SPLASH_COLS, rows: SPLASH_ROWS })
  const out = {
    frame: dissolve({ words: [SPLASH_WORD, ' '], cols: SPLASH_COLS, rows: SPLASH_ROWS }),
    ...bannerTimeline(SPLASH_WORD, ' '),
  }
  return { in: intro, settled: intro.frame(intro.end), out }
}

/** The clip's frame `elapsed` seconds into a play lasting `seconds`. */
export function clipAt(clip: Clip, elapsed: number, seconds: number): { text: string; done: boolean } {
  const k = Math.min(1, Math.max(0, elapsed) / seconds)
  const t = k >= 1 ? clip.end : clip.start + k * (clip.end - clip.start)
  return { text: clip.frame(t), done: t >= clip.end }
}
