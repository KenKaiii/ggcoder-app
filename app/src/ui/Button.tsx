import { View } from 'nitro-ui-renderer'
import { useTheme } from '../theme'
import { Icon } from './Icon'
import type { IconName } from './icons'
import { Tap, type Layout } from './Tap'
import { Txt } from './Txt'
import type { HapticKind } from '../platform'

export interface ButtonProps {
  label: string
  onPress: () => void
  /** primary: the one bright fill on a screen. plain: a quiet outline. text: words only. danger: words in error ink. */
  kind?: 'primary' | 'plain' | 'text' | 'danger'
  icon?: IconName
  disabled?: boolean
  busy?: boolean
  hint?: string
  layout?: Layout
  haptic?: HapticKind
}

export function Button({ label, onPress, kind = 'plain', icon, disabled, busy, hint, layout, haptic }: ButtonProps) {
  const t = useTheme()
  const fill = kind === 'primary' ? t.c.bright : kind === 'plain' ? t.c.wash : undefined
  const ink = kind === 'primary' ? t.c.onBright : kind === 'danger' ? t.c.error : t.c.text
  return (
    <Tap
      onPress={onPress}
      label={busy ? `${label}, working` : label}
      {...(hint ? { hint } : {})}
      disabled={disabled || busy}
      {...(haptic ? { haptic } : {})}
      layout={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: kind === 'text' || kind === 'danger' ? t.space.sm : t.space.lg,
        gap: t.space.sm,
        ...layout,
      }}
      style={{ cornerRadius: t.radius.control, ...(fill ? { background: fill } : {}) }}
    >
      {icon && <Icon name={icon} size={18} color={ink} />}
      <Txt variant="body" color={ink} fontWeight={kind === 'primary' ? 'semibold' : 'medium'} lineHeight={Math.round(t.type.body * t.type.controlLeading)}>
        {busy ? `${label}…` : label}
      </Txt>
    </Tap>
  )
}

export function IconButton({ icon, label, onPress, tone, disabled }: { icon: IconName; label: string; onPress: () => void; tone?: 'text' | 'textDim'; disabled?: boolean }) {
  const t = useTheme()
  return (
    <Tap onPress={onPress} label={label} {...(disabled ? { disabled } : {})} layout={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <View>
        <Icon name={icon} size={22} color={t.c[tone ?? 'text']} />
      </View>
    </Tap>
  )
}
