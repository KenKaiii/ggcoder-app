import { iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/Scanner'

/** A full-screen camera that reads one QR code. */
@iOS({ language: 'swift', implementation: { className: 'HybridScanner' } })
export declare class Scanner extends HybridObject {
  /** The code's text, or undefined when the user cancels. Rejects when the camera is unavailable or denied. */
  static scanQR(prompt: string): Promise<string | undefined>
}
