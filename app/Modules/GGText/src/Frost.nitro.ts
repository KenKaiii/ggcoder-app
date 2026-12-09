import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/Frost'

/** A blur of whatever scrolls behind a floating header or message box, growing toward the screen's edge. It adds no colour. */
@iOS({ language: 'swift', implementation: { className: 'HybridFrost' } })
export declare class Frost extends View {
  public constructor()
  /** The solid surface the band becomes under Reduce Transparency, as 0xRRGGBBAA. */
  tint: number
  /** True when the frost rises from the bottom edge; false when it hangs from the top. */
  fromBottom: boolean
}
