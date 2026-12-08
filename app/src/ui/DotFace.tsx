import { View } from 'nitro-ui-renderer'
import { AccessibleView } from 'app-ggtext'
import { useTheme } from '../theme'
import { playFailed } from '../theme/tokens'
import type { PlayCritter } from '../wire/protocol'
import { dotGrid, type CritterMood } from './dot-critter'

/** The art fills about 70% of its box, so a filling face draws 1.4× larger (DotCritter FILL_SCALE). */
const FILL_SCALE = 1.4

/** A captain's (or coder's) Dot matrix face in its tint: one round view per lit dot, a still frame. */
export function DotFace({ critter, size, mood = 'idle', fill = false, label }: { critter: PlayCritter; size: number; mood?: CritterMood; fill?: boolean; label?: string }) {
  const t = useTheme()
  const art = fill ? Math.round(size * FILL_SCALE) : size
  const grid = dotGrid(critter, art, mood)
  const k = art / 32
  const off = (size - art) / 2
  const color = mood === 'failed' ? playFailed : t.play.tint[critter.tint]
  const r = grid.r * k
  const glow = r * 1.9
  const dots = (
    <>
      {grid.glow &&
        grid.dots.map((d) => (
          <View
            key={`g${d.x}-${d.y}`}
            layout={{ position: 'absolute', left: off + d.x * k - glow, top: off + d.y * k - glow, width: glow * 2, height: glow * 2 }}
            style={{ background: color, cornerRadius: glow, opacity: 0.18 * d.a }}
          />
        ))}
      {grid.dots.map((d) => (
        <View
          key={`${d.x}-${d.y}`}
          layout={{ position: 'absolute', left: off + d.x * k - r, top: off + d.y * k - r, width: r * 2, height: r * 2 }}
          style={{ background: color, cornerRadius: r, opacity: d.a }}
        />
      ))}
    </>
  )
  // Decoration unless it says who it is.
  if (label) return <AccessibleView isElement role="image" label={label} layout={{ width: size, height: size }}>{dots}</AccessibleView>
  return <View layout={{ width: size, height: size }}>{dots}</View>
}
