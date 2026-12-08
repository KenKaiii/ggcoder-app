import { Image } from 'nitro-ui-renderer'
import { useTheme } from '../theme'
import type { Palette } from '../theme/tokens'
import { icons, type IconName } from './icons'

export function Icon({ name, size = 22, tone = 'text', color }: { name: IconName; size?: number; tone?: keyof Palette; color?: string }) {
  const t = useTheme()
  const ink = color ?? t.c[tone]
  return <Image image={icons[name]} resizeMode="contain" layout={{ width: size, height: size }} style={{ tintColor: ink }} />
}
