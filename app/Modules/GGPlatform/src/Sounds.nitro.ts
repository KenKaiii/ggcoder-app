import { iOS, type HybridObject } from 'nitro-core'
import type { SoundKind } from './types/SoundKind'

export * from '#nitro/Sounds'

/** GG's short sounds, played as system sounds: quiet with the ring switch off, and never interrupting other audio. */
@iOS({ language: 'swift', implementation: { className: 'HybridSounds' } })
export declare class Sounds extends HybridObject {
  static play(kind: SoundKind): void
}
