import type { ReactNode } from 'react'
import { View } from 'nitro-ui-renderer'
import { useTheme } from '../theme'
import { Glyph } from './Glyph'
import { Icon } from './Icon'
import { Tap } from './Tap'
import { Txt } from './Txt'

// The cards above the message box (Needs you, an open question) share two columns, measured from the
// card's edge: marks and faces centred in a 24pt column, and every line of text starting after it.
/** The card's own padding around its rows. */
export const TRAY_PAD = 4
/** Where the mark column starts. */
export const TRAY_EDGE = 8
export const TRAY_MARK = 24
export const TRAY_GAP = 10
/** Where text starts. */
export const TRAY_TEXT = TRAY_EDGE + TRAY_MARK + TRAY_GAP

/** A mark or face, centred in the mark column. */
export function TrayMark({ children }: { children: ReactNode }) {
  return <View layout={{ width: TRAY_MARK, alignItems: 'center', justifyContent: 'center' }}>{children}</View>
}

/** Words after a head's label: the label's size, quieter ink, one line. */
export function TrayDetail({ children }: { children: string }) {
  return <Txt variant="body" tone="textMuted" numberOfLines={1} layout={{ flexShrink: 1 }}>{children}</Txt>
}

/**
 * A card's head: the Needs you mark, a label, its detail on the same line and size, and a chevron that
 * points down to fold the card and up to open it. `inset`: how far in from the card's edge it sits.
 * `end`: a key after the chevron (close).
 */
export function TrayHead({ label, detail, open, onToggle, a11yLabel, hint, inset = 0, end }: { label: string; detail?: ReactNode; open: boolean; onToggle: () => void; a11yLabel: string; hint?: string; inset?: number; end?: ReactNode }) {
  const t = useTheme()
  const side = TRAY_EDGE - inset
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', minHeight: 44 }}>
      <Tap
        onPress={onToggle}
        label={a11yLabel}
        {...(hint ? { hint } : {})}
        expanded={open}
        layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', columnGap: TRAY_GAP, minHeight: 44, paddingLeft: side, paddingRight: end ? 0 : side }}
      >
        <TrayMark>
          <Glyph status="ask" />
        </TrayMark>
        <View layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: t.space.sm, overflow: 'hidden' }}>
          <Txt variant="body" tone="text" fontWeight="medium" numberOfLines={1} layout={{ flexShrink: 0 }}>{label}</Txt>
          {detail}
        </View>
        <View layout={{ width: TRAY_MARK, alignItems: 'center' }} style={{ rotate: open ? 0 : 180 }}>
          <Icon name="chevronDown" size={16} tone="textMuted" />
        </View>
      </Tap>
      {end}
    </View>
  )
}
