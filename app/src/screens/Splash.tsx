import { useEffect, useRef, useState } from 'react'
import { AnimationCurve, View, type ViewRef } from 'nitro-ui-renderer'
import { AccessibleView, RichTextView } from 'app-ggtext'
import { createAsciiHeat, heatRuns, stepAsciiHeat, stillWarm } from '../ascii/heat'
import { splashAt, splashFrames, splashShimmer, SPLASH_FADE_S } from '../ascii/splash'
import { useReducedMotion } from '../store/prefs'
import { useTheme } from '../theme'
import { mix } from '../theme/tokens'
import { MONO_ADVANCE } from '../ui/mono-width'
import { monoRuns } from '../ui/runs'

const frames = splashFrames()
const settled: { text: string; levels: Uint8Array } = { text: frames.settled, levels: new Uint8Array(frames.settled.length) }
// Desktop BootSplash uses an eight-point Cascadia cell, two cells per bead.
const FONT_SIZE = 8 / MONO_ADVANCE
const FALLBACK_MS = 10_000

export function Splash({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const { c, mono } = useTheme()
  const reduced = useReducedMotion()
  const [frame, setFrame] = useState(() => ({ ...settled, text: frames.in.frame(0) }))
  const backdrop = useRef<ViewRef>(null)
  const readyNow = useRef(ready)

  useEffect(() => {
    readyNow.current = ready
    if (ready) {
      if (reduced) onDone()
      return
    }
    const timer = setTimeout(() => {
      readyNow.current = true
      if (reduced) onDone()
    }, FALLBACK_MS)
    return () => clearTimeout(timer)
  }, [ready, reduced, onDone])

  useEffect(() => {
    if (reduced) return
    const heat = createAsciiHeat()
    let last = 0
    let clock = 0
    let readyAt: number | null = null
    let shimmerAt: number | null = null
    let revealed = false
    const step = (now: number) => {
      // Count painted time so a busy launch never skips the face forming.
      const dt = last ? Math.min(0.05, Math.max(0, now - last) / 1000) : 0
      last = now
      clock += dt
      if (readyAt === null && readyNow.current) readyAt = clock
      const at = splashAt(frames, clock, readyAt)
      if (at.done) return onDone()
      if (at.held && readyAt === null && !stillWarm(heat)) {
        shimmerAt ??= clock
        setFrame({ text: at.text, levels: splashShimmer(clock - shimmerAt) })
      } else {
        setFrame({ text: at.text, levels: stepAsciiHeat(at.text, heat, dt) })
      }
      if (at.reveal && !revealed) {
        revealed = true
        const v = backdrop.current
        if (v) v.animate(SPLASH_FADE_S, AnimationCurve.EaseOut, () => (v.opacity = 0)).startAnimation()
      }
      raf = requestAnimationFrame(step)
    }
    let raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [reduced, onDone])

  const { text, levels } = reduced ? settled : frame
  const palette = [c.splashInk, mix(c.splashInk, c.splashHot, 0.55), c.splashHot]
  const runs = monoRuns(heatRuns(text, levels).map((r) => ({ text: r.text, color: palette[r.level] ?? c.splashInk })))
  const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const
  return (
    <View layout={{ ...fill, alignItems: 'center', justifyContent: 'center' }}>
      <View ref={backdrop} layout={fill} style={{ background: c.glass }} />
      <AccessibleView isElement label="GG Coder" role="image">
        <RichTextView
          runs={runs}
          fontSize={FONT_SIZE}
          lineHeightMultiple={16 / FONT_SIZE}
          monoFont={mono}
          codeBackground="transparent"
          selectable={false}
        />
      </AccessibleView>
    </View>
  )
}
