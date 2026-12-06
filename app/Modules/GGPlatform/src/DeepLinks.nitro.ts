import { iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/DeepLinks'

/** `ggcoder://` links that open the app (the desktop's pairing link). */
@iOS({ language: 'swift', implementation: { className: 'HybridDeepLinks' } })
export declare class DeepLinks extends HybridObject {
  /** The link the app was opened with and nobody has read yet, once. */
  static takePending(): string | undefined
  /** Links that arrive while the app runs. Returns an id for `removeListener`. */
  static addListener(listener: (url: string) => void): number
  static removeListener(id: number): void
}
