import { Image } from 'nitro-ui-renderer'
import { useTheme } from '../theme'
import type { Palette } from '../theme/tokens'
import { icons, type IconName } from './icons'
import { ICON_PIXEL, PIXEL_ICONS } from './pixel'
import { PixelIcon } from './PixelIcon'

export function Icon({ name, size = 22, tone = 'text', color }: { name: IconName; size?: number; tone?: keyof Palette; color?: string }) {
  const t = useTheme()
  const ink = color ?? t.c[tone]
  const pixel = ICON_PIXEL[name]
  if (pixel) {
    const rows = PIXEL_ICONS[pixel]
    const grid = Math.max(rows.length, rows[0]?.length ?? 0)
    return <PixelIcon name={pixel} px={Math.max(1, Math.round(size / grid))} color={ink} />
  }
  return <Image image={icons[name]} resizeMode="contain" layout={{ width: size, height: size }} style={{ tintColor: ink }} />
}
