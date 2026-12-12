// The launch moment (desktop BootSplash.tsx): the icon's bead face condenses
// from coral dust, holds a beat, then dissolves, the app showing through its
// last grains.
import { BEADS, FACE_COLS, FACE_ROWS, faceIn, faceOut } from './boot-face'
import type { Frame } from './vendor/ascii-rest/types'

export const SPLASH_COLS = FACE_COLS
export const SPLASH_ROWS = FACE_ROWS
/** Seconds the face takes to condense: it always forms in full. */
export const SPLASH_IN_S = 1.2
/** Seconds a just-formed face holds before it dissolves. */
export const SPLASH_HOLD_S = 0.3
/** Seconds it takes to dissolve. */
export const SPLASH_OUT_S = 0.9
/** How far through the dissolve the backdrop starts fading, so both end together. */
export const SPLASH_REVEAL_AT = 0.6
/** The backdrop fading off the app, in seconds. */
export const SPLASH_FADE_S = 0.36
export const SPLASH_SHIMMER_S = 2.2

// Desktop boot-shimmer: a tilted band crosses the face only while waiting for startup.
export function splashShimmer(seconds: number): Uint8Array {
  const levels = new Uint8Array((FACE_COLS + 1) * FACE_ROWS - 1)
  const center = (2 * ((seconds / SPLASH_SHIMMER_S) % 1) - 0.5) * FACE_COLS
  for (const { c, r } of BEADS) {
    const distance = Math.abs(c + 0.35 * (r - FACE_ROWS / 2) - center) / FACE_COLS
    levels[r * (FACE_COLS + 1) + c] = distance < 0.08 ? 2 : distance < 0.22 ? 1 : 0
  }
  return levels
}

export interface Clip {
  frame: Frame
  start: number
  end: number
}

export function splashFrames(): { in: Clip; settled: string; out: Clip } {
  return {
    in: { frame: faceIn, start: 0, end: 1 },
    settled: faceIn(1),
    out: { frame: faceOut, start: 0, end: 1 },
  }
}

/** The clip's frame `elapsed` seconds into a play lasting `seconds`. */
export function clipAt(clip: Clip, elapsed: number, seconds: number): { text: string; done: boolean } {
  const k = Math.min(1, Math.max(0, elapsed) / seconds)
  const t = k >= 1 ? clip.end : clip.start + k * (clip.end - clip.start)
  return { text: clip.frame(t), done: t >= clip.end }
}

export interface SplashMoment {
  text: string
  /** Formed and waiting for the app. */
  held: boolean
  /** Far enough through the dissolve to fade the backdrop. */
  reveal: boolean
  done: boolean
}

/**
 * Pure: the splash `clock` seconds in, the app ready since `readyAt` (null: not yet).
 * The face forms in full, and a face that has just formed holds a beat before it goes.
 */
export function splashAt(f: ReturnType<typeof splashFrames>, clock: number, readyAt: number | null): SplashMoment {
  const outAt = readyAt === null ? null : Math.max(SPLASH_IN_S + SPLASH_HOLD_S, readyAt)
  if (outAt === null || clock < outAt) {
    const text = clock < SPLASH_IN_S ? clipAt(f.in, clock, SPLASH_IN_S).text : f.settled
    return { text, held: clock >= SPLASH_IN_S, reveal: false, done: false }
  }
  const into = clock - outAt
  const { text, done } = clipAt(f.out, into, SPLASH_OUT_S)
  const gone = done || !text.trim()
  return { text, held: false, reveal: gone || into >= SPLASH_OUT_S * SPLASH_REVEAL_AT, done: gone }
}
