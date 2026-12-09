// Paces streamed text so the paint rhythm stops being the network rhythm (the desktop's useSmoothText).
// Text reveals toward what has arrived on every frame, draining any backlog in about DRAIN_MS, and
// lands in whole words.

/** Target time to drain the unrevealed backlog. */
export const DRAIN_MS = 250
/** Slowest reveal rate: keeps a 3-character backlog moving. */
const MAX_CHAR_INTERVAL_MS = 5
/** Minimum gap between commits: each one re-parses the reply's markdown. */
export const COMMIT_MS = 33
/** How long after the last growth the text still counts as animating: the reveal plus the last word's ink. */
export const SETTLE_MS = 1100
/** A partial last word waits this long for its next letters once the stream stops. */
const WORD_TAIL_MS = 90
/** A "word" longer than this (a URL, a long path) shows as it grows. */
const MAX_HELD_CHARS = 40

export interface RevealClock {
  now(): number
  frame(run: () => void): unknown
  cancelFrame(handle: unknown): void
  after(ms: number, run: () => void): unknown
  cancel(handle: unknown): void
}

export interface RevealOutput {
  text(text: string): void
  animating(on: boolean): void
}

/**
 * The reveal itself, free of React: the hook feeds it text and paints what it commits. The text it
 * starts with is shown at once; only later growth is paced, and text that isn't an extension snaps.
 */
export class TextReveal {
  /** How far the reveal has advanced (may end mid-word). */
  private current: string
  /** What has arrived. */
  private target: string
  /** What is on screen: `current` cut back to a word boundary. */
  shown: string
  private raf: unknown = null
  private lastFrame = 0
  private lastCommit = 0
  private settle: unknown = null
  private tail: unknown = null
  private hold: boolean

  constructor(text: string, hold: boolean, private readonly out: RevealOutput, private readonly clock: RevealClock) {
    this.current = text
    this.target = text
    this.shown = text
    this.hold = hold
  }

  /** More is still coming: a half-arrived last word stays back until it ends, or until this turns off. */
  setHold(hold: boolean): void {
    this.hold = hold
    if (!hold && this.raf === null && this.shown !== this.current) this.show(this.current)
  }

  setText(text: string, reduced: boolean): void {
    if (this.target === text) return
    if (reduced || !text.startsWith(this.current)) {
      this.stop()
      this.current = text
      this.target = text
      this.shown = text
      this.out.text(text)
      return
    }
    this.clock.cancel(this.tail)
    this.target = text
    this.out.animating(true)
    this.clock.cancel(this.settle)
    this.settle = this.clock.after(SETTLE_MS, () => this.out.animating(false))
    if (this.raf === null) {
      this.lastFrame = this.clock.now()
      this.advance()
    }
  }

  /** A different text takes this reveal over (a recycled row shows another message): all of it at once, nothing announced. */
  reset(text: string, hold: boolean): void {
    this.stop()
    this.clock.cancel(this.settle)
    this.current = text
    this.target = text
    this.shown = text
    this.hold = hold
  }

  stop(): void {
    if (this.raf !== null) this.clock.cancelFrame(this.raf)
    this.raf = null
    this.clock.cancel(this.tail)
  }

  dispose(): void {
    this.stop()
    this.clock.cancel(this.settle)
  }

  /** The part of `current` to show: up to the last word boundary while a word is still incomplete. */
  private wholeWords(): string {
    const { current, target, shown } = this
    const next = target.charAt(current.length)
    if (current === '' || /\s$/.test(current) || (next !== '' && /\s/.test(next))) return current
    const cut = Math.max(current.lastIndexOf(' '), current.lastIndexOf('\n')) + 1
    if (current.length - cut > MAX_HELD_CHARS || cut <= shown.length) return shown
    return current.slice(0, cut)
  }

  private show(text: string): void {
    if (text.length <= this.shown.length) return
    this.shown = text
    this.out.text(text)
  }

  private advance(): void {
    const now = this.clock.now()
    let budget = now - this.lastFrame
    const remaining = this.target.length - this.current.length
    const perChar = Math.min(MAX_CHAR_INTERVAL_MS, DRAIN_MS / Math.max(remaining, 1))
    let add = 0
    while (budget >= perChar && add < remaining) {
      add++
      budget -= perChar
    }
    this.raf = add === remaining ? null : this.clock.frame(() => this.advance())
    if (add === 0) return
    this.current = this.target.slice(0, this.current.length + add)
    this.lastFrame = now - budget
    const caughtUp = add === remaining
    // The catch-up frame always commits, so the throttle never leaves the tail unpainted.
    if (caughtUp || now - this.lastCommit >= COMMIT_MS) {
      this.lastCommit = now
      this.show(this.wholeWords())
    }
    if (caughtUp && this.shown !== this.current && !this.hold) {
      this.clock.cancel(this.tail)
      this.tail = this.clock.after(WORD_TAIL_MS, () => this.show(this.current))
    }
  }
}
