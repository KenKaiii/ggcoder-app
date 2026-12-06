import { useEffect, useRef, type ReactNode } from 'react'
import { AnimationCurve, View, type ViewRef } from 'nitro-ui-renderer'
import { useReducedMotion } from '../store/prefs'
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
