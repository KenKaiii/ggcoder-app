import { useEffect, useMemo, useRef, useState } from 'react'
import { AccessibleView, RichTextView } from 'app-ggtext'
import { asciiTitle, TITLE_MAX_COLS } from '../ascii/title'
import { createAsciiHeat, solidShades, heatRuns, stepAsciiHeat, stillWarm } from '../ascii/heat'
import { useReducedMotion } from '../store/prefs'
import { useTheme } from '../theme'
import { mix } from '../theme/tokens'
import { MONO_ADVANCE } from './mono-width'
import { monoRuns } from './runs'
import { useLaunched } from './launched'
import { useRootWidth } from './screen-size'

/** The dissolve's own 20 fps. */
const TICK_MS = 50
/** The empty thread's hero letters at their largest, so both read as one family. */
const MAX_FONT = 7
const LINE_HEIGHT = 1.05

const NO_HEAT: Uint8Array = new Uint8Array(0)

/**
 * A screen's title in the empty thread's ASCII lettering: it condenses out of coral dust, cools, and now
 * and again crumbles and forms again. It plays only while `active` (its screen on top, the splash gone).
 * Reduce Motion shows it formed.
 */
export function AsciiTitle({ word, active }: { word: string; active: boolean }) {
  const t = useTheme()
  const reduced = useReducedMotion()
  const launched = useLaunched()
  const title = useMemo(() => asciiTitle(word), [word])
  // Every page's title at one size: the size the widest fits.
  const fontSize = Math.min(MAX_FONT, (useRootWidth() - 2 * t.space.gutter) / (Math.max(TITLE_MAX_COLS, title.cols) * MONO_ADVANCE))
  const [frame, setFrame] = useState(() => ({ text: reduced ? title.still : title.at(0).text, levels: NO_HEAT }))
  const heat = useRef(createAsciiHeat())
  const playing = active && launched && !reduced

  useEffect(() => {
    if (reduced) setFrame({ text: title.still, levels: NO_HEAT })
    if (!playing) return
    let last = Date.now()
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      const now = Date.now()
      const slept = (now - last) / 1000
      last = now
      const { text, restLeft } = title.step(slept)
      setFrame({ text, levels: stepAsciiHeat(text, heat.current, Math.min(0.1, slept)) })
      // Resting and cool: nothing moves until it re-forms, so sleep until then.
      timer = setTimeout(tick, restLeft > 0 && !stillWarm(heat.current) ? restLeft * 1000 : TICK_MS)
    }
    timer = setTimeout(tick, 0)
    return () => clearTimeout(timer)
  }, [title, playing, reduced])

  // Shaded cells wash out on either page (under 3:1): set the letters solid; light mode in the darkest ink.
  const rest = t.name === 'light' ? t.c.text : t.c.textSecondary
  const palette = [rest, mix(rest, t.c.heat, 0.55), t.c.heat]
  const runs = monoRuns(heatRuns(solidShades(frame.text), frame.levels).map((r) => ({ text: r.text, color: palette[r.level] ?? rest })))
  return (
    <AccessibleView isElement role="header" label={word.toLowerCase()} layout={{ alignSelf: 'flex-start' }}>
      <RichTextView runs={runs} fontSize={fontSize} lineHeightMultiple={LINE_HEIGHT} monoFont={t.mono} codeBackground="rgba(0,0,0,0)" selectable={false} />
    </AccessibleView>
  )
}
