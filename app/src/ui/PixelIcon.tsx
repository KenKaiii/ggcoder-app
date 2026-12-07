import { View } from 'nitro-ui-renderer'
import { PIXEL_ICONS, pixelRuns, type PixelName } from './pixel'

/** An icon drawn in square pixels: one lit run per View, as the desktop draws its marks. */
export function PixelIcon({ name, px, color }: { name: PixelName; px: number; color: string }) {
  const rows: readonly string[] = PIXEL_ICONS[name]
  const w = (rows[0]?.length ?? 0) * px
  const h = rows.length * px
  return (
    <View layout={{ width: w, height: h }}>
      {pixelRuns(rows).map((r) => (
        <View key={`${r.x}-${r.y}`} layout={{ position: 'absolute', left: r.x * px, top: r.y * px, width: r.w * px, height: px }} style={{ background: color }} />
      ))}
    </View>
  )
}
