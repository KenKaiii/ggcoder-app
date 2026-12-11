import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { AnimationCurve, View, type ViewProps, type ViewRef } from 'nitro-ui-renderer'
import { useReducedMotion } from '../store/prefs'
import { useFold } from './spring'
import { useTheme } from '../theme'

/** Width of the sweeping bar, in points. */
const BAR = 120

/** A thin bar sweeps across the top while the agent works. */
export function ProgressSweep({ active }: { active: boolean }) {
  const t = useTheme()
  const reduced = useReducedMotion()
  const track = useRef<ViewRef>(null)
  const bar = useRef<ViewRef>(null)
  useEffect(() => {
    const b = bar.current
    if (!b) return
    if (!active || reduced) {
      b.setTranslation(-BAR, 0, 0)
      return
    }
    const width = track.current?.getFrame().width || 390
    const sweep = () => {
      b.setTranslation(-BAR, 0, 0)
      b.animate(1.2, AnimationCurve.EaseInOut, () => b.setTranslation(width, 0, 0)).startAnimation()
    }
    sweep()
    const timer = setInterval(sweep, 1600)
    return () => clearInterval(timer)
  }, [active, reduced])
  return (
    <View ref={track} layout={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2 }} isUserInteractionEnabled={false}>
      <View ref={bar} layout={{ position: 'absolute', top: 0, left: 0, width: BAR, height: 2 }} style={{ background: t.c.textSecondary }} />
    </View>
  )
}

/** The working status breathes in and out rather than spinning. */
export function Breathe({ active, children }: { active: boolean; children: ReactNode }) {
  const reduced = useReducedMotion()
  const ref = useRef<ViewRef>(null)
  useEffect(() => {
    const v = ref.current
    if (!v) return
    v.opacity = 1
    if (!active || reduced) return
    let dim = false
    const timer = setInterval(() => {
      dim = !dim
      v.animate(0.6, AnimationCurve.EaseInOut, () => {
        v.opacity = dim ? 0.45 : 1
      }).startAnimation()
    }, 600)
    return () => {
      clearInterval(timer)
      v.opacity = 1
    }
  }, [active, reduced])
  return <View ref={ref}>{children}</View>
}

/** Turns its child clockwise, a third of a turn per step (iOS animates the shorter way, so never more). Still under Reduce Motion. */
export function Spin({ active, periodMs = 1960, children }: { active: boolean; periodMs?: number; children: ReactNode }) {
  const reduced = useReducedMotion()
  const ref = useRef<ViewRef>(null)
  useEffect(() => {
    const v = ref.current
    if (!v) return
    v.setRotation(0)
    if (!active || reduced) return
    let angle = 0
    const stepMs = periodMs / 3
    const step = () => {
      angle = (angle + 120) % 360
      v.animate(stepMs / 1000, AnimationCurve.Linear, () => v.setRotation(angle)).startAnimation()
    }
    step()
    const timer = setInterval(step, stepMs)
    return () => {
      clearInterval(timer)
      v.setRotation(0)
    }
  }, [active, reduced, periodMs])
  return <View ref={ref}>{children}</View>
}

/** Its child brightens and settles back over `periodMs` (the desktop's shimmer, as a pulse): `over` fades in on top of `base`. */
export function Pulse({ active, base, over, periodMs = 2400 }: { active: boolean; base: ReactNode; over: ReactNode; periodMs?: number }) {
  const reduced = useReducedMotion()
  const ref = useRef<ViewRef>(null)
  useEffect(() => {
    const v = ref.current
    if (!v) return
    v.opacity = 0
    if (!active || reduced) return
    let lit = false
    const half = periodMs / 2
    const step = () => {
      lit = !lit
      v.animate(half / 1000, AnimationCurve.EaseInOut, () => {
        v.opacity = lit ? 1 : 0
      }).startAnimation()
    }
    step()
    const timer = setInterval(step, half)
    return () => {
      clearInterval(timer)
      v.opacity = 0
    }
  }, [active, reduced, periodMs])
  return (
    <View>
      {base}
      <View ref={ref} layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} isUserInteractionEnabled={false}>
        {over}
      </View>
    </View>
  )
}

/** Fades in on mount and out when `leaving` (the working line's 240ms). Instant under Reduce Motion. */
export function Fade({ leaving, children }: { leaving: boolean; children: ReactNode }) {
  const t = useTheme()
  const reduced = useReducedMotion()
  const ref = useRef<ViewRef>(null)
  // Hidden before the first frame, so it never flashes in at full ink.
  useLayoutEffect(() => {
    if (ref.current && !reduced) ref.current.opacity = 0
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    const v = ref.current
    if (!v) return
    if (reduced) {
      v.opacity = leaving ? 0 : 1
      return
    }
    // A list row renders inside UIKit's snapshot update, which runs with animations off: start after it.
    const id = setTimeout(() => {
      v.animate(t.motion.mediumMs / 1000, AnimationCurve.EaseOut, () => {
        v.opacity = leaving ? 0 : 1
      }).startAnimation()
    }, 0)
    return () => clearTimeout(id)
  }, [leaving, reduced, t.motion.mediumMs])
  return (
    <View ref={ref}>
      {children}
    </View>
  )
}

/** How far a new chat row rises as it fades in. */
const ARRIVE_RISE = 8

/**
 * A chat row that has just arrived (your message, the first words of a reply, a finished turn's foot)
 * fades in and rises into place. One bound again while scrolling shows whole at once, and so does
 * everything under Reduce Motion. `id` says which row this is: list rows are reused.
 */
export function Arrive({ id, fresh, children }: { id: string | number; fresh: boolean; children: ReactNode }) {
  const t = useTheme()
  const reduced = useReducedMotion()
  const ref = useRef<ViewRef>(null)
  const played = useRef<string | number | null>(null)
  useLayoutEffect(() => {
    const v = ref.current
    if (!v || played.current === id) return
    if (!fresh || reduced) {
      played.current = null
      v.opacity = 1
      v.setTranslation(0, 0, 0)
      return
    }
    played.current = id
    v.opacity = 0
    v.setTranslation(0, ARRIVE_RISE, 0)
    // A list row renders inside UIKit's snapshot update, which runs with animations off: start after it.
    setTimeout(() => {
      if (ref.current !== v) return
      v.animate(t.motion.mediumMs / 1000, AnimationCurve.EaseOut, () => {
        v.opacity = 1
        v.setTranslation(0, 0, 0)
      }).startAnimation()
    }, 0)
  }, [id, fresh, reduced, t.motion.mediumMs])
  return <View ref={ref}>{children}</View>
}

/** Hidden until `shown`, then fades in (at once under Reduce Motion). Hiding again is immediate. */
export function Show({ shown, layout, children }: { shown: boolean; layout?: NonNullable<ViewProps['layout']>; children: ReactNode }) {
  const t = useTheme()
  const reduced = useReducedMotion()
  const ref = useRef<ViewRef>(null)
  const was = useRef(shown)
  useLayoutEffect(() => {
    const v = ref.current
    if (!v) return
    const rising = shown && !was.current
    was.current = shown
    if (!rising || reduced) {
      v.opacity = shown ? 1 : 0
      return
    }
    v.animate(t.motion.mediumMs / 1000, AnimationCurve.EaseOut, () => {
      v.opacity = 1
    }).startAnimation()
  }, [shown, reduced, t.motion.mediumMs])
  // Hidden, it takes no touches: a drag on a list nobody can see would unpin it from its newest row.
  return <View ref={ref} isUserInteractionEnabled={shown} {...(layout ? { layout } : {})}>{children}</View>
}

/** How far a floating pill rises as it comes in, and sinks as it goes. */
const FLOAT_RISE = 8

/** A floating pill: fades and rises in when mounted, sinks and fades when `leaving`. Instant under Reduce Motion. */
export function Float({ leaving, layout, children }: { leaving: boolean; layout?: NonNullable<ViewProps['layout']>; children: ReactNode }) {
  const t = useTheme()
  const reduced = useReducedMotion()
  const ref = useRef<ViewRef>(null)
  useLayoutEffect(() => {
    const v = ref.current
    if (!v || reduced) return
    v.opacity = 0
    v.setTranslation(0, FLOAT_RISE, 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    const v = ref.current
    if (!v) return
    const settle = () => {
      v.opacity = leaving ? 0 : 1
      v.setTranslation(0, leaving ? FLOAT_RISE : 0, 0)
    }
    if (reduced) {
      settle()
      return
    }
    const id = setTimeout(() => v.animate(t.motion.mediumMs / 1000, AnimationCurve.EaseOut, settle).startAnimation(), 0)
    return () => clearTimeout(id)
  }, [leaving, reduced, t.motion.mediumMs])
  return <View ref={ref} {...(layout ? { layout } : {})}>{children}</View>
}

/** How far swapped content sinks on its way out and rises on its way in. */
const SWAP_RISE = 8

/**
 * A value that changes with a fade: what was showing sinks out, then the new value rises in. Draw `shown`
 * (it trails the real value by the way out) inside the view that takes `ref`. Instant under Reduce Motion.
 */
export function useSwap<T>(value: T): { shown: T; ref: RefObject<ViewRef | null> } {
  const t = useTheme()
  const reduced = useReducedMotion()
  const ref = useRef<ViewRef>(null)
  const [shown, setShown] = useState(value)
  const mounted = useRef(false)
  const out = useRef(false)
  useEffect(() => {
    const v = ref.current
    if (Object.is(value, shown)) {
      // Changed back before the old value had gone: bring it back.
      if (out.current && v) {
        out.current = false
        v.animate(t.motion.fastMs / 1000, AnimationCurve.EaseOut, () => {
          v.opacity = 1
          v.setTranslation(0, 0, 0)
        }).startAnimation()
      }
      return
    }
    if (!v || reduced) {
      setShown(value)
      return
    }
    out.current = true
    v.animate(t.motion.fastMs / 1000, AnimationCurve.EaseIn, () => {
      v.opacity = 0
      v.setTranslation(0, -SWAP_RISE, 0)
    }).startAnimation()
    const id = setTimeout(() => setShown(value), t.motion.fastMs)
    return () => clearTimeout(id)
  }, [value, shown, reduced, t.motion.fastMs])
  useLayoutEffect(() => {
    if (!mounted.current) {
      mounted.current = true
      return
    }
    const v = ref.current
    if (!v) return
    out.current = false
    if (reduced) {
      v.opacity = 1
      v.setTranslation(0, 0, 0)
      return
    }
    v.opacity = 0
    v.setTranslation(0, SWAP_RISE, 0)
    const id = setTimeout(() => {
      v.animate(t.motion.mediumMs / 1000, AnimationCurve.EaseOut, () => {
        v.opacity = 1
        v.setTranslation(0, 0, 0)
      }).startAnimation()
    }, 0)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown])
  return { shown, ref }
}

/**
 * Its child opens and folds away in the spring (useFold) rather than in one frame, and unmounts once
 * folded. `collapse`: extra layout while folded, as a negative margin that takes back a parent's gap.
 */
export function Fold({ present, appear, collapse, children }: { present: boolean; appear?: boolean; collapse?: NonNullable<ViewProps['layout']>; children: ReactNode }) {
  const ref = useRef<ViewRef>(null)
  const { mounted, folded } = useFold(present, ref, appear)
  if (!mounted) return null
  return (
    <View ref={ref} layout={{ overflow: 'hidden', ...(folded ? { height: 0, ...collapse } : {}) }} style={{ opacity: folded ? 0 : 1 }} isUserInteractionEnabled={present}>
      {children}
    </View>
  )
}
