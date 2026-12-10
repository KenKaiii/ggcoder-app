import { Text, type TextProps } from 'nitro-ui-renderer'
import { useTheme } from '../theme'
import type { Palette } from '../theme/tokens'

export type TxtVariant = 'caption' | 'meta' | 'body' | 'read' | 'title' | 'large' | 'display'

export interface TxtProps extends Omit<TextProps, 'color' | 'fontSize' | 'font'> {
  variant?: TxtVariant
  tone?: keyof Palette
  /** Cascadia Code: marks, paths, code. */
  mono?: boolean
  color?: string
}

/** Text in the theme's type scale and inks. */
export function Txt({ variant = 'body', tone = 'text', mono = false, color, fontWeight, lineHeight, ...rest }: TxtProps) {
  const t = useTheme()
  const size = t.type[variant]
  const leading = variant === 'read' || variant === 'body' ? t.type.readLeading : t.type.controlLeading
  return (
    <Text
      {...rest}
      fontSize={mono ? size - 1 : size}
      {...(mono ? { font: t.mono } : { fontWeight: fontWeight ?? (variant === 'title' || variant === 'large' ? 'semibold' : variant === 'display' ? 'medium' : 'regular') })}
      lineHeight={lineHeight ?? Math.round(size * leading)}
      color={color ?? t.c[tone]}
    />
  )
}
