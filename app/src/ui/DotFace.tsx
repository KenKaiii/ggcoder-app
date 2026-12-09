import { useEffect, useMemo, useRef } from 'react'
import { AccessibleView, DotCanvasView, type DotCanvas } from 'app-ggtext'
import { useReducedMotion } from '../store/prefs'
import { useTheme } from '../theme'
import { playFailed } from '../theme/tokens'
import type { PlayCritter } from '../wire/protocol'
import { subscribeCritterTick } from './critter-clock'
import { dotFrame, dotGrid, FACE_VIEW, motionFor, placeDots, type CritterMood } from './dot-critter'

/**
 * A captain's (or coder's) Dot matrix face in its tint, its whole reach inside the box. `live` plays the
 * desktop's motion (blinks, glances, hops and its mood's shine); otherwise, or with reduced motion, a
 * still frame.
 */
export function DotFace({ critter, size, mood = 'idle', label, live = false, seed }: {
  critter: PlayCritter
  size: number
  mood?: CritterMood
  label?: string
  live?: boolean
  /** Picks its own idle habit and timing (an id); defaults to its look. */
  seed?: string
}) {
  const t = useTheme()
  const reduced = useReducedMotion()
  const canvas = useRef<DotCanvas>(null)
  // The desktop decides dot style by the size the 32-unit art draws at.
  const art = Math.round((size * 32) / Math.max(FACE_VIEW.w, FACE_VIEW.h))
  const tint = mood === 'failed' ? playFailed : t.play.tint[critter.tint]
  const still = useMemo(() => placeDots(dotGrid(critter, art, mood), size, tint), [critter, art, mood, size, tint])
  const key = seed ?? `${critter.body}/${critter.ears}/${critter.eyes}/${critter.tint}`
  const moving = live && !reduced

  useEffect(() => {
    const view = canvas.current
    if (!view) return
    if (!moving) {
      view.dots = still
      return
    }
    const habit = motionFor(key)
    return subscribeCritterTick((seconds) => {
      view.dots = placeDots(dotFrame(critter, art, mood, seconds, false, habit), size, tint)
    })
  }, [moving, still, key, critter, art, mood, size, tint])

  // A face keeps its size beside a long name.
  const box = { width: size, height: size, flexShrink: 0 }
  const dots = <DotCanvasView ref={canvas} layout={box} dots={still} />
  // Decoration unless it says who it is.
  if (label) return <AccessibleView isElement role="image" label={label} layout={box}>{dots}</AccessibleView>
  return dots
}
