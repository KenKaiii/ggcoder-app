import { iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/A11y'

/** System accessibility settings and announcements. */
@iOS({ language: 'swift', implementation: { className: 'HybridA11y' } })
export declare class A11y extends HybridObject {
  /** Speaks `message` through VoiceOver when it's running. */
  static announce(message: string): void
  static isReduceMotionEnabled(): boolean
  static isVoiceOverRunning(): boolean
  /** Calls back when Reduce Motion changes; returns an id for `removeListener`. */
  static addReduceMotionListener(listener: (enabled: boolean) => void): number
  static removeListener(id: number): void
}
