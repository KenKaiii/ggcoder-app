import { View } from 'nitro-ui-renderer'
import { useTheme } from '../theme'
import { mix } from '../theme/tokens'
import critters from './critters.json'

interface Sil {
  id: string
  w: number
  h: number
  f: string[][]
}

const roster = critters as Sil[]

/** FNV-1a, as the desktop picks a project's critter (critter-sprites.ts hashKey). */
export function hashKey(key: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

export function projectCritter(path: string): Sil {
  return roster[hashKey(path) % roster.length] ?? roster[0]!
}

/** A project's critter: a flat 9×9 silhouette in the theme's ink, dimmer at rest. */
export function Critter({ path, size = 18, active = false }: { path: string; size?: number; active?: boolean }) {
  const t = useTheme()
  const sil = projectCritter(path)
  const cell = size / 9
  const ink = active ? t.c.bright : mix(t.c.bright, t.c.glass, 0.38)
  const rows = sil.f[0]!
  return (
    <View layout={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View layout={{ width: sil.w * cell, height: sil.h * cell }}>
        {rows.flatMap((row, y) =>
          [...row].map((c, x) =>
            c === '#' ? (
              <View
                key={`${x}-${y}`}
                layout={{ position: 'absolute', left: x * cell, top: y * cell, width: cell, height: cell }}
                style={{ background: ink }}
              />
            ) : null,
          ),
        )}
      </View>
    </View>
  )
}
