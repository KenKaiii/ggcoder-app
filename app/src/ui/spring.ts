import { useContext, useLayoutEffect, useReducer, useRef, useState, type RefObject } from 'react'
import { RendererContext, type ViewRef } from 'nitro-ui-renderer'
import { useReducedMotion } from '../store/prefs'
import { withLeaving, type Kept } from './leaving'

/** How long the spring takes to settle (0.5 s, critically damped), with a little to spare. */
export const SPRING_MS = 550

/**
 * Layout changes that spring into place, as the question card does: the change commits inside a spring,
 * so every frame it moves (heights, fades) animates together. `ref` goes on any view on screen. Views
 * that stay mounted move; new ones would grow from nothing, so keep what opens mounted, at height 0.
 */
export function useSpringLayout(own?: RefObject<ViewRef | null>): { ref: RefObject<ViewRef | null>; run: (change: () => void) => void } {
  const renderer = useContext(RendererContext)
  const reduced = useReducedMotion()
  const made = useRef<ViewRef>(null)
  const ref = own ?? made
  const run = (change: () => void) => {
    const v = ref.current
    if (!v || !renderer || reduced) return change()
    v.animateSpring(0.5, 1, () => renderer.flushSync(change)).startAnimation()
  }
  return { ref, run }
}

/**
 * Something that comes and goes, opened and folded in the spring instead of in one frame. Coming, it
 * mounts folded (lay it out at height 0, faded) and opens a tick later; going, it folds and stays
 * mounted until the spring settles. `appear`: open in the spring on first mount too (off, what's there
 * when the screen opens just shows). Under Reduce Motion it comes and goes at once.
 */
export function useFold(present: boolean, ref: RefObject<ViewRef | null>, appear = false): { mounted: boolean; folded: boolean } {
  const { run } = useSpringLayout(ref)
  const reduced = useReducedMotion()
  const [mounted, setMounted] = useState(present)
  const [folded, setFolded] = useState(present && appear)
  if (present && !mounted) {
    setMounted(true)
    setFolded(true)
  }
  const first = useRef(true)
  useLayoutEffect(() => {
    const initial = first.current
    first.current = false
    if (present) {
      if (initial && !appear) return
      // A tick on: flushSync can't apply inside React's commit, and the change would land in one frame.
      const open = setTimeout(() => run(() => setFolded(false)), 0)
      return () => clearTimeout(open)
    }
    if (initial) return
    const fold = setTimeout(() => run(() => setFolded(true)), 0)
    const end = setTimeout(() => setMounted(false), SPRING_MS)
    return () => (clearTimeout(fold), clearTimeout(end))
    // Only a change of `present` starts a fold; `run` is new every render.
  }, [present])
  if (reduced) return { mounted: present, folded: false }
  return { mounted, folded }
}

/** A list whose entries fold out: one that leaves stays where it was, `present: false`, until the spring settles. */
export function useWithLeaving<T>(next: readonly { key: string; item: T }[]): Kept<T>[] {
  const shown = useRef<Kept<T>[]>([])
  const expired = useRef(new Set<string>())
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const [, bump] = useReducer((n: number) => n + 1, 0)
  for (const e of next) expired.current.delete(e.key)
  const out = withLeaving(shown.current, next, expired.current)
  shown.current = out
  useLayoutEffect(() => {
    for (const e of out) {
      const timer = timers.current.get(e.key)
      if (e.present) {
        if (timer) (clearTimeout(timer), timers.current.delete(e.key))
        continue
      }
      if (timer) continue
      timers.current.set(e.key, setTimeout(() => {
        timers.current.delete(e.key)
        expired.current.add(e.key)
        bump()
      }, SPRING_MS))
    }
  })
  useLayoutEffect(() => () => timers.current.forEach(clearTimeout), [])
  return out
}
