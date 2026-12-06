import { useMemo, useRef, type ReactNode } from 'react'
import {
  AnimationCurve,
  GestureRecognizerState,
  LongPressGestureRecognizer,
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
  haptic?: HapticKind
  layout?: Layout
  style?: SharedStyleProps
  children?: ReactNode
}

/** Anything tappable: press feedback by opacity (no lift), a hit area of at least 44 pt, and its role spoken. */
export function Tap({ onPress, onLongPress, label, hint, role = 'button', selected, disabled, expanded, haptic: feel, layout, style, children }: TapProps) {
  const pressed = useRef(false)
  const gestures = useMemo(() => {
    if (disabled) return []
    const press = new LongPressGestureRecognizer()
    press.minimumPressDuration = 0
    press.allowableMovement = 12
    press.onLongPress = (r, view) => {
      const fade = (to: number) => view.animate(0.12, AnimationCurve.EaseOut, () => (view.opacity = to)).startAnimation()
      if (r.state === GestureRecognizerState.Began) {
        pressed.current = true
        fade(0.55)
      } else if (r.state === GestureRecognizerState.Ended || r.state === GestureRecognizerState.Cancelled || r.state === GestureRecognizerState.Failed) {
        fade(1)
        if (r.state === GestureRecognizerState.Ended && pressed.current) {
          if (feel) haptic(feel)
          onPress?.()
        }
        pressed.current = false
      }
    }
    const list = [press]
    if (onLongPress) {
      const hold = new LongPressGestureRecognizer()
      hold.minimumPressDuration = 0.45
      hold.onLongPress = (r) => {
        if (r.state !== GestureRecognizerState.Began) return
        // The press that turned into a hold isn't a tap any more.
        pressed.current = false
        haptic('medium')
        onLongPress()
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
