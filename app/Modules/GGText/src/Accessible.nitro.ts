import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'
import type { AccessibleRole } from './types/AccessibleRole'

export * from '#nitro/Accessible'

/** A container that speaks for itself (or for its children grouped as one element) to assistive tech. */
@iOS({ language: 'swift', implementation: { className: 'HybridAccessible' } })
export declare class Accessible extends View {
  public constructor()
  /** One element for the whole container; false lets each child speak. */
  isElement: boolean
  label?: string
  hint?: string
  value?: string
  role: AccessibleRole
  selected: boolean
  disabled: boolean
  /** Shown expanded or collapsed (folded tool rows); undefined when it doesn't fold. */
  expanded?: boolean
  /** Hidden from assistive tech with everything inside (content behind an open drawer). */
  hidden: boolean
  /** Assistive tech stays inside this view while it shows (an open drawer). */
  modal: boolean
  /** Runs when VoiceOver activates the element; otherwise a tap reaches its gestures. */
  onActivate?: () => void
}
