import { describe, expect, test } from 'bun:test'
import { TextReveal, type RevealClock } from './smooth-text'

/** Frames every 16ms and timers, driven by advancing a fake time. */
function fakeClock() {
  let time = 0
  let nextId = 1
  const frames = new Map<number, () => void>()
  const timers = new Map<number, { at: number; run: () => void }>()
  const clock: RevealClock = {
    now: () => time,
    frame: (run) => (frames.set(nextId, run), nextId++),
    cancelFrame: (h) => void frames.delete(h as number),
    after: (ms, run) => (timers.set(nextId, { at: time + ms, run }), nextId++),
    cancel: (h) => void timers.delete(h as number),
  }
  const advance = (ms: number) => {
    const end = time + ms
    while (time < end) {
      time = Math.min(end, time + 16)
      for (const [id, t] of [...timers]) if (t.at <= time) (timers.delete(id), t.run())
      const due = [...frames]
      frames.clear()
      for (const [, run] of due) run()
    }
  }
  return { clock, advance }
}

function setup(initial = '', hold = false) {
  const { clock, advance } = fakeClock()
  const state = { text: initial, animating: false }
  const reveal = new TextReveal(initial, hold, { text: (t) => (state.text = t), animating: (on) => (state.animating = on) }, clock)
  return { reveal, state, advance }
}

describe('TextReveal', () => {
  test('the text present at the start is shown at once', () => {
    const { state } = setup('already finished')
    expect(state.text).toBe('already finished')
    expect(state.animating).toBe(false)
  })

  test('reveals growth gradually, then catches up fully', () => {
    const { reveal, state, advance } = setup()
    const full = 'hello world, this is a streamed sentence'
    reveal.setText(full, false)
    advance(80)
    expect(state.animating).toBe(true)
    expect(state.text.length).toBeGreaterThan(0)
    expect(state.text.length).toBeLessThan(full.length)
    expect(full.startsWith(state.text)).toBe(true)
    advance(500)
    expect(state.text).toBe(full)
  })

  test('stops animating once the stream settles', () => {
    const { reveal, state, advance } = setup()
    reveal.setText('done', false)
    advance(100)
    expect(state.animating).toBe(true)
    advance(1500)
    expect(state.animating).toBe(false)
  })

  test('shows each word whole, never a word still gaining letters', () => {
    const { reveal, state, advance } = setup()
    const full = 'alpha bravo charlie delta echo foxtrot golf hotel india juliet'
    reveal.setText(full, false)
    const seen = new Set<string>()
    for (let i = 0; i < 30; i++) {
      advance(16)
      seen.add(state.text)
    }
    expect(seen.size).toBeGreaterThan(3)
    for (const text of seen) {
      if (text === '' || text === full) continue
      expect(full.charAt(text.length) === ' ' || /\s$/.test(text)).toBe(true)
    }
    expect(state.text).toBe(full)
  })

  test('shows a partial last word once no more letters arrive', () => {
    const { reveal, state, advance } = setup()
    reveal.setText('a partial str', false)
    advance(60)
    expect(state.text.trimEnd()).toBe('a partial')
    advance(200)
    expect(state.text).toBe('a partial str')
    reveal.setText('a partial stream', false)
    advance(300)
    expect(state.text).toBe('a partial stream')
  })

  test('holds a half-arrived word through a network gap while more is coming', () => {
    const { reveal, state, advance } = setup('', true)
    reveal.setText('the co', false)
    advance(1000)
    expect(state.text.trimEnd()).toBe('the')
    reveal.setText('the cold start', false)
    advance(400)
    expect(state.text).toContain('cold')
    reveal.setText('the cold start is fa', false)
    advance(400)
    expect(state.text.endsWith('fa')).toBe(false)
    reveal.setHold(false)
    advance(16)
    expect(state.text).toBe('the cold start is fa')
  })

  test('snaps when the text is replaced rather than extended', () => {
    const { reveal, state, advance } = setup()
    reveal.setText('an unreviewed draft', false)
    advance(500)
    reveal.setText('the reviewed answer', false)
    expect(state.text).toBe('the reviewed answer')
  })

  test('reset hands the reveal to another text: whole at once, and growth from there reveals as usual', () => {
    const { reveal, state, advance } = setup()
    reveal.setText('the first message, still arriving', false)
    advance(40)
    const landed = state.text
    reveal.reset('another message', false)
    expect(reveal.shown).toBe('another message')
    // The first message's pending frames are gone, and nothing is announced: the row already drew the new text.
    advance(600)
    expect(state.text).toBe(landed)
    reveal.setText('another message grows', false)
    advance(600)
    expect(state.text).toBe('another message grows')
  })

  test('reduced motion snaps every change', () => {
    const { reveal, state } = setup('one')
    reveal.setText('one two three', true)
    expect(state.text).toBe('one two three')
  })
})
