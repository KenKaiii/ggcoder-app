import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/Glass'

/** The system's glass as a control's surface: what is behind shows through it. A background only; touches pass through. */
@iOS({ language: 'swift', implementation: { className: 'HybridGlass' } })
export declare class Glass extends View {
  public constructor()
  /** The app's theme, which the glass follows rather than the system's. */
  dark: boolean
  /** Corner radius in points; negative for a capsule. */
  radius: number
}
