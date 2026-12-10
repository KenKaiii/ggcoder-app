import { Text, View } from 'nitro-ui-renderer'
import { GlassView } from 'app-ggtext'
import { useTheme } from '../theme'
import { over } from '../theme/tokens'
import { Icon } from './Icon'
import type { IconName } from './icons'
import { Tap, type Layout } from './Tap'
import type { HapticKind } from '../platform'
import { KEY_SIZES, keyHit, type KeySize } from './key-sizes'

export interface ButtonProps {
  label: string
  onPress: () => void
  /** primary: bright ink on glass, the screen's main act. plain: quieter ink on glass. text: words only. danger: words in error ink. */
  kind?: 'primary' | 'plain' | 'text' | 'danger'
  /** sm in the chat, md (the default) in sheets, lg for a sheet's main actions. */
  size?: KeySize
  icon?: IconName
  disabled?: boolean
  busy?: boolean
  hint?: string
  layout?: Layout
  haptic?: HapticKind
}

/** A capsule key on the system's glass: the primary in bright ink, semibold; plain in secondary ink. Text and danger are words only. */
export function Button({ label, onPress, kind = 'plain', size = 'md', icon, disabled, busy, hint, layout, haptic }: ButtonProps) {
  const t = useTheme()
  const k = KEY_SIZES[size]
  const glass = kind === 'primary' || kind === 'plain'
  const ink = kind === 'primary' ? t.c.bright : kind === 'danger' ? t.c.error : t.c.textSecondary
  const words = kind === 'text' || kind === 'danger'
  return (
    <Tap
      onPress={onPress}
      label={busy ? `${label}, working` : label}
      {...(hint ? { hint } : {})}
      disabled={disabled || busy}
      {...(haptic ? { haptic } : {})}
      layout={{ justifyContent: 'center', minHeight: keyHit(size), ...layout }}
    >
      <View
        layout={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: k.height,
          paddingHorizontal: words ? Math.round(k.pad / 2) : k.pad,
          gap: size === 'sm' ? 6 : t.space.sm,
          ...(glass ? { overflow: 'hidden' as const } : {}),
        }}
        style={{ cornerRadius: k.height / 2 }}
      >
        {glass && <Glass />}
        {icon && <Icon name={icon} size={k.icon} color={ink} />}
        <Text fontSize={k.text} fontWeight={kind === 'primary' ? 'semibold' : 'medium'} lineHeight={Math.round(k.text * 1.25)} color={ink} numberOfLines={1}>
          {busy ? `${label}…` : label}
        </Text>
      </View>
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

/** A header's round key: 44pt. `glass`: floating over the chat, its surface is the system's glass and the chat shows through. */
export const ROUND_KEY = 44

export function RoundKey({ icon, label, onPress, selected, disabled, glass }: { icon: IconName; label: string; onPress: () => void; selected?: boolean; disabled?: boolean; glass?: boolean }) {
  const t = useTheme()
  return (
    <Tap
      onPress={onPress}
      label={label}
      {...(selected !== undefined ? { selected } : {})}
      {...(disabled ? { disabled } : {})}
      layout={{ width: ROUND_KEY, height: ROUND_KEY, alignItems: 'center', justifyContent: 'center' }}
      style={glass ? { cornerRadius: ROUND_KEY / 2 } : { background: over(selected ? t.c.washStrong : t.c.wash, t.c.panel), cornerRadius: ROUND_KEY / 2 }}
    >
      {glass && <Glass />}
      <Icon name={icon} size={20} tone={selected || glass ? 'bright' : 'text'} />
    </Tap>
  )
}

/** The system's glass filling its parent, behind the parent's content. `radius` for a box taller than one line; a capsule otherwise. */
export function Glass({ radius }: { radius?: number }) {
  const t = useTheme()
  return <GlassView dark={t.name === 'dark'} {...(radius !== undefined ? { radius } : {})} layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
}
