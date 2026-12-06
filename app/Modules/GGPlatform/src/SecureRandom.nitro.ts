import { iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/SecureRandom'

/** Cryptographically secure random bytes from the OS (SecRandomCopyBytes). */
@iOS({ language: 'swift', implementation: { className: 'HybridSecureRandom' } })
export declare class SecureRandom extends HybridObject {
  /** `count` random bytes; throws when the OS generator fails. */
  static bytes(count: number): ArrayBuffer
}
