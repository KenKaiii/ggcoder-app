import { iOS, type HybridObject } from 'nitro-core'
import type { HapticKind } from './types/HapticKind'

export * from '#nitro/Haptics'

/** Taptic feedback. Silent where the device has none or the user turned it off. */
@iOS({ language: 'swift', implementation: { className: 'HybridHaptics' } })
export declare class Haptics extends HybridObject {
  static play(kind: HapticKind): void
}
