import { useEffect, useRef, useState } from 'react'
import { AnimationCurve, View, type ViewRef } from 'nitro-ui-renderer'
import { AccessibleView, RichTextView } from 'app-ggtext'
import { createAsciiHeat, heatRuns, stepAsciiHeat, stillWarm } from '../ascii/heat'
import { splashAt, splashFrames, SPLASH_FADE_S } from '../ascii/splash'
import { motionReduced } from '../store/prefs'
import { useTheme } from '../theme'
import { mix } from '../theme/tokens'
import { monoRuns } from '../ui/runs'

/**
 * Over the native launch screen's bare backdrop: the icon's bead face condenses
 * from coral dust, holds, then dissolves while the backdrop fades off the app
 * (desktop BootSplash). Under Reduce Motion the face stands still and fades.
 */
export function Splash({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const t = useTheme()
  const frames = useRef(splashFrames()).current
  const still = useRef(motionReduced()).current
  const [text, setText] = useState(() => (still ? frames.settled : frames.in.frame(0)))
  const [levels, setLevels] = useState<Uint8Array>(() => new Uint8Array(text.length))
  const host = useRef<ViewRef>(null)
  const backdrop = useRef<ViewRef>(null)
  const heat = useRef(createAsciiHeat())
  const readyNow = useRef(ready)
  const wake = useRef(() => {})

  useEffect(() => {
    readyNow.current = ready
    if (ready) wake.current()
  }, [ready])

  useEffect(() => {
    if (still) return
    let raf = 0
    let last = 0
    // Seconds of painted frames; a stalled frame counts as at most 50ms.
    let clock = 0
    let readyAt: number | null = null
    let revealed = false
    const step = (now: number) => {
      raf = 0
      const dt = last ? Math.min(0.05, Math.max(0, now - last) / 1000) : 0
      last = now
      clock += dt
      if (readyAt === null && readyNow.current) readyAt = clock
      const at = splashAt(frames, clock, readyAt)
      setText(at.text)
      setLevels(stepAsciiHeat(at.text, heat.current, dt))
      if (at.reveal && !revealed) {
        revealed = true
        const v = backdrop.current
        if (v) v.animate(SPLASH_FADE_S, AnimationCurve.EaseOut, () => (v.opacity = 0)).startAnimation()
      }
      if (at.done) return onDone()
      // Formed, cooled and the app not ready: sleep until it is.
      if (at.held && readyAt === null && !stillWarm(heat.current)) {
        last = 0
        return
      }
      raf = requestAnimationFrame(step)
    }
    wake.current = () => {
      if (!raf) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => {
      wake.current = () => {}
      cancelAnimationFrame(raf)
    }
  }, [still, frames, onDone])

  useEffect(() => {
    if (!still || !ready) return
    const v = host.current
    if (!v) return onDone()
    const fade = v.animate(0.25, AnimationCurve.EaseOut, () => (v.opacity = 0))
    fade.startAnimation()
    const timer = setTimeout(onDone, 420)
    return () => clearTimeout(timer)
  }, [still, ready, onDone])

  const palette = [t.c.bright, mix(t.c.bright, t.c.heat, 0.55), t.c.heat]
  const runs = monoRuns(heatRuns(text, levels).map((r) => ({ text: r.text, color: palette[r.level] ?? t.c.bright })))
  const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const
  return (
    <View ref={host} layout={{ ...fill, alignItems: 'center', justifyContent: 'center' }}>
      <View ref={backdrop} layout={fill} style={{ background: t.c.glass }} />
      <AccessibleView isElement label="GG Coder" role="image">
        <RichTextView
          runs={runs}
          fontSize={12}
          lineHeightMultiple={1.2}
          monoFont={t.mono}
          codeBackground="rgba(0,0,0,0)"
          selectable={false}
        />
      </AccessibleView>
    </View>
  )
}
