import { useMemo, useRef, type ReactNode } from 'react'
import {
  GestureRecognizerState,
  LongPressGestureRecognizer,
  TapGestureRecognizer,
  type SharedStyleProps,
  type ViewProps,
  type ViewRef,
} from 'nitro-ui-renderer'
import { AccessibleView, type AccessibleRole } from 'app-ggtext'
import { haptic, type HapticKind } from '../platform'

export type Layout = NonNullable<ViewProps['layout']>

export interface TapProps {
  onPress?: () => void
  onLongPress?: () => void
  /** What VoiceOver says; defaults to the children's own text. */
  label?: string
  hint?: string
  role?: AccessibleRole
  selected?: boolean
  disabled?: boolean
  expanded?: boolean
  /** The feel of a press: light by default, false for none. */
  haptic?: HapticKind | false
  layout?: Layout
  style?: SharedStyleProps
  children?: ReactNode
}

/** Anything tappable: a hit area of at least 44 pt and its role spoken. A tap recognizer, so drags still scroll. */
// focus-visible: AccessibleView takes keyboard focus when it can be pressed and draws the system halo.
export function Tap({ onPress, onLongPress, label, hint, role = 'button', selected, disabled, expanded, haptic: feel = 'light', layout, style, children }: TapProps) {
  // A hold that fires also lifts as a tap; this flag keeps that lift from pressing too.
  const holding = useRef(false)
  const gestures = useMemo(() => {
    if (disabled) return []
    // A tap, not a press: a press claims the touch on contact and stops a scroll that starts over the row.
    const press = new TapGestureRecognizer()
    press.onTap = () => {
      if (holding.current) {
        holding.current = false
        return
      }
      if (feel) haptic(feel)
      onPress?.()
    }
    const list: (TapGestureRecognizer | LongPressGestureRecognizer)[] = [press]
    if (onLongPress) {
      const hold = new LongPressGestureRecognizer()
      hold.minimumPressDuration = 0.45
      hold.onLongPress = (r) => {
        if (r.state === GestureRecognizerState.Began) {
          holding.current = true
          haptic('medium')
          onLongPress()
        } else if (r.state === GestureRecognizerState.Cancelled || r.state === GestureRecognizerState.Failed) {
          holding.current = false
        }
      }
      list.push(hold)
    }
    return list
  }, [disabled, onPress, onLongPress, feel])

  return (
    <AccessibleView
      isElement
      role={role}
      {...(label !== undefined ? { label } : {})}
      {...(hint !== undefined ? { hint } : {})}
      {...(expanded !== undefined ? { expanded } : {})}
      selected={selected ?? false}
      disabled={disabled ?? false}
      {...(onPress && !disabled ? { onActivate: onPress } : {})}
      layout={{ minHeight: 44, ...layout }}
      style={{ ...style, opacity: disabled ? 0.45 : (style?.opacity ?? 1) }}
      gestureRecognizers={gestures}
    >
      {children}
    </AccessibleView>
  )
}

export type { ViewRef }
