import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

export * from '#nitro/DotCanvas'

/** A Dot face's circles drawn in one pass, so they stay sharp at any size. */
@iOS({ language: 'swift', implementation: { className: 'HybridDotCanvas' } })
export declare class DotCanvas extends View {
  public constructor()
  /** Four numbers per circle, painted in order: x and y in points from the box's top left, radius, and 0xRRGGBB. */
  dots: number[]
}
