import { useEffect, useRef, useState } from 'react'
import { AnimationCurve, TextInput, View, type TextInputRef, type ViewRef } from 'nitro-ui-renderer'
import { AccessibleView, RichTextView } from 'app-ggtext'
import { createAsciiHeat, heatRuns, stepAsciiHeat } from '../ascii/heat'
import { clipAt, splashFrames, SPLASH_OUT_S } from '../ascii/splash'
import { motionReduced } from '../store/prefs'
import { useTheme } from '../theme'
import { mix } from '../theme/tokens'
import { monoRuns } from '../ui/runs'

/** Seconds the settled GG cools from coral before it dissolves. */
const COOL_S = 0.55

/**
 * Over the native launch screen's static GG: the same GG, fresh from coral
 * dust, cooling, then dissolving into the app (desktop BootSplash). Under
 * Reduce Motion it holds still and fades.
 */
export function Splash({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const t = useTheme()
  const frames = useRef(splashFrames()).current
  const [text, setText] = useState(frames.settled)
  const [levels, setLevels] = useState<Uint8Array>(() => new Uint8Array(frames.settled.length))
  const host = useRef<ViewRef>(null)
  const heat = useRef(createAsciiHeat())
  const warm = useRef<TextInputRef>(null)

  // Show and hide the keyboard once, under the splash, so the first real show in the chat is fast.
  useEffect(() => {
    const up = setTimeout(() => {
      warm.current?.focus()
      setTimeout(() => warm.current?.blur(), 350)
    }, 300)
    return () => clearTimeout(up)
  }, [])

  useEffect(() => {
    // Primed blank so every settled cell starts hot, as if it had just condensed.
    stepAsciiHeat(frames.settled.replace(/[^\n]/g, ' '), heat.current, 0)
    setLevels(stepAsciiHeat(frames.settled, heat.current, 0))
  }, [frames])

  useEffect(() => {
    if (!ready) return
    if (motionReduced()) {
      const v = host.current
      if (!v) return onDone()
      const fade = v.animate(0.25, AnimationCurve.EaseOut, () => (v.opacity = 0))
      fade.startAnimation()
      const timer = setTimeout(onDone, 420)
      return () => clearTimeout(timer)
    }
    let raf = 0
    let last = 0
    let clock = 0
    const step = (now: number) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0
      last = now
      clock += dt
      if (clock < COOL_S) {
        setLevels(stepAsciiHeat(frames.settled, heat.current, dt))
      } else {
        const { text: frame, done } = clipAt(frames.out, clock - COOL_S, SPLASH_OUT_S)
        setText(frame)
        setLevels(stepAsciiHeat(frame, heat.current, dt))
        if (done || !frame.trim()) {
          onDone()
          return
        }
      }
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [ready, frames, onDone])

  const palette = [t.c.bright, mix(t.c.bright, t.c.heat, 0.55), t.c.heat]
  const runs = monoRuns(heatRuns(text, levels).map((r) => ({ text: r.text, color: palette[r.level] ?? t.c.bright })))
  return (
    <View
      ref={host}
      layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}
      style={{ background: t.c.glass }}
    >
      <TextInput ref={warm} layout={{ position: 'absolute', width: 1, height: 1 }} style={{ opacity: 0 }} />
      <AccessibleView isElement label="GG Coder" role="image">
        <RichTextView
          runs={runs}
          fontSize={10.87}
          lineHeightMultiple={1.2}
          monoFont={t.mono}
          codeBackground="rgba(0,0,0,0)"
          selectable={false}
        />
      </AccessibleView>
    </View>
  )
}
