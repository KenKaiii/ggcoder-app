import { useEffect, useRef, useState } from 'react'
import { TextReveal, type RevealClock } from '../markdown/smooth-text'
import { useReducedMotion } from '../store/prefs'

const CLOCK: RevealClock = {
  now: () => performance.now(),
  frame: (run) => requestAnimationFrame(run),
  // Nitro's timers throw on a null handle.
  cancelFrame: (handle) => handle != null && cancelAnimationFrame(handle as number),
  after: (ms, run) => setTimeout(run, ms),
  cancel: (handle) => handle != null && clearTimeout(handle as ReturnType<typeof setTimeout>),
}

/**
 * The paced prefix of streamed `text` (markdown/smooth-text.ts). `holdPartial` while more is coming keeps a
 * half-arrived last word back. `animating` stays on while the reveal runs and its last words ink in.
 * `owner` says whose text this is: a list row is recycled for another message, and that message must show
 * whole in the same render, or the row draws (and is measured at) the last message's text for a frame.
 */
export function useSmoothText(text: string, holdPartial: boolean, owner: string | number): { text: string; animating: boolean } {
  const reduced = useReducedMotion()
  const [shown, setShown] = useState(text)
  const [animating, setAnimating] = useState(false)
  const [owned, setOwned] = useState(owner)
  if (owned !== owner) {
    setOwned(owner)
    setShown(text)
    setAnimating(false)
  }
  const reveal = useRef<TextReveal | null>(null)
  reveal.current ??= new TextReveal(text, holdPartial, { text: setShown, animating: setAnimating }, CLOCK)
  // Before the text effect, so a new owner's text is already the reveal's own when that one runs.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) first.current = false
    else reveal.current!.reset(text, holdPartial)
    // Only a new owner resets; its text and hold are read as they are then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner])
  useEffect(() => reveal.current!.setHold(holdPartial), [holdPartial])
  useEffect(() => reveal.current!.setText(text, reduced), [text, reduced])
  useEffect(() => () => reveal.current!.dispose(), [])
  return owned === owner ? { text: shown, animating } : { text, animating: false }
}
