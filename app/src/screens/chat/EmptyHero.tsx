import { useEffect, useRef, useState } from 'react'
import { AnimationCurve, View, type ViewRef } from 'nitro-ui-renderer'
import { AccessibleView, RichTextView } from 'app-ggtext'
import { createAsciiHeat, heatRuns, stepAsciiHeat, stillWarm } from '../../ascii/heat'
import { HERO_COLS, HERO_ROWS, heroChange, heroPerch, heroPlayer, heroStill } from '../../ascii/hero'
import { useReducedMotion } from '../../store/prefs'
import { useTheme } from '../../theme'
import { mix } from '../../theme/tokens'
import { DotFace } from '../../ui/DotFace'
import { MONO_ADVANCE } from '../../ui/mono-width'
import { monoRuns } from '../../ui/runs'
import { useRootWidth } from '../../ui/screen-size'
import { Txt } from '../../ui/Txt'
import type { PlayCritter } from '../../wire/protocol'
import { spokenPhrase } from './empty-state'

/** The dissolve's own 20 fps. */
const TICK_MS = 50
/** Letters stop growing on a wide screen. */
const MAX_FONT = 7
const LINE_HEIGHT = 1.05
/** The perched critter's face. */
const PERCH = 30
const HOP_S = 0.45

const NO_HEAT: Uint8Array = new Uint8Array(0)

/**
 * An empty thread's page (desktop AsciiHero): a phrase forming out of coral dust, resting, then
 * dissolving into the next, with the thread's critter perched on its letters and a line on what to
 * do next. Ticks only while letters move or cool. Reduce Motion holds one phrase still.
 */
export function EmptyHero({ phrases, hint, critter }: { phrases: readonly string[]; hint: string; critter: PlayCritter | null }) {
  const t = useTheme()
  const reduced = useReducedMotion()
  const width = useRootWidth() - 2 * t.space.gutter
  const fontSize = Math.min(MAX_FONT, width / (HERO_COLS * MONO_ADVANCE))
  // One phrase picked per open, then the rest in turn.
  const [first] = useState(() => Math.floor(Math.random() * phrases.length))
  const [index, setIndex] = useState(first)
  const phrase = phrases[index % phrases.length] ?? ''
  // Moving, it starts as dust; still, as the formed phrase.
  const [frame, setFrame] = useState(() => ({ text: reduced ? heroStill(phrase) : heroChange(null, phrase).at(0).text, levels: NO_HEAT }))

  useEffect(() => {
    const n = phrases.length
    if (n === 0) return
    if (reduced) {
      setIndex(first)
      setFrame({ text: heroStill(phrases[first % n]!), levels: NO_HEAT })
      return
    }
    const player = heroPlayer(phrases, first)
    const heat = createAsciiHeat()
    let last = Date.now()
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      const now = Date.now()
      const slept = (now - last) / 1000
      last = now
      const { text, index, restLeft } = player.step(slept)
      setIndex(index)
      setFrame({ text, levels: stepAsciiHeat(text, heat, Math.min(0.1, slept)) })
      // Resting and cool: nothing moves until the next phrase, so sleep until then.
      timer = setTimeout(tick, restLeft > 0 && !stillWarm(heat) ? restLeft * 1000 : TICK_MS)
    }
    timer = setTimeout(tick, 0)
    return () => clearTimeout(timer)
  }, [phrases, reduced, first])

  // The rows' height, measured once the letters are laid out, places the critter on them.
  const host = useRef<ViewRef>(null)
  const [rowH, setRowH] = useState(0)
  useEffect(() => {
    const id = setTimeout(() => {
      const h = host.current?.getFrame().height ?? 0
      if (h > 0) setRowH(h / (HERO_ROWS * 2))
    }, 0)
    return () => clearTimeout(id)
  }, [fontSize])
  const perchView = useRef<ViewRef>(null)
  const placed = useRef(false)
  useEffect(() => {
    const v = perchView.current
    const perch = heroPerch(heroStill(phrase))
    if (!v || !perch || rowH <= 0) return
    const col = fontSize * MONO_ADVANCE
    const x = (perch.col + 0.5) * col - PERCH / 2
    const y = perch.row * rowH - PERCH
    // Hops to the next phrase's last letter as it forms.
    if (!placed.current || reduced) v.setTranslation(x, y, 0)
    else v.animate(HOP_S, AnimationCurve.EaseInOut, () => v.setTranslation(x, y, 0)).startAnimation()
    placed.current = true
  }, [phrase, rowH, fontSize, reduced])

  const rest = t.c.textSecondary
  const palette = [rest, mix(rest, t.c.heat, 0.55), t.c.heat]
  const runs = monoRuns(heatRuns(frame.text, frame.levels).map((r) => ({ text: r.text, color: palette[r.level] ?? rest })))
  return (
    <AccessibleView isElement role="header" label={`${spokenPhrase(phrase)}. ${hint}`} layout={{ alignItems: 'center', gap: t.space.lg, paddingHorizontal: t.space.gutter }}>
      <View ref={host}>
        <RichTextView runs={runs} fontSize={fontSize} lineHeightMultiple={LINE_HEIGHT} monoFont={t.mono} codeBackground="rgba(0,0,0,0)" selectable={false} />
        {critter && (
          <View ref={perchView} layout={{ position: 'absolute', left: 0, top: 0, width: PERCH, height: PERCH }} style={{ opacity: rowH > 0 ? 1 : 0 }}>
            <DotFace critter={critter} size={PERCH} live mood="idle" />
          </View>
        )}
      </View>
      <Txt variant="body" tone="textMuted" textAlign="center">{hint}</Txt>
    </AccessibleView>
  )
}
