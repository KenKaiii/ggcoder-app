import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/KeyboardDock'

/** Lifts its content above the software keyboard on the native side, so keyboard frames never reach JavaScript. */
@iOS({ language: 'swift', implementation: { className: 'HybridKeyboardDock' } })
export declare class KeyboardDock extends View {
  public constructor()
  /** Points kept between the content and the keyboard's top edge while it is up. */
  gap: number
  /** The list beside the dock runs underneath it, inset by the dock's height. */
  under: boolean
  /** A tap landed outside the dock (the chat, the header); it reaches what's there too. */
  onTapOutside?: () => void
}
