import { iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/Keychain'

/**
 * Secrets kept in the Keychain, readable only while this device is unlocked
 * and never synced or restored to another device.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridKeychain' } })
export declare class Keychain extends HybridObject {
  static get(key: string): string | undefined
  /** Throws when the Keychain refuses the write. */
  static set(key: string, value: string): void
  /** True when something was removed. */
  static remove(key: string): boolean
}
