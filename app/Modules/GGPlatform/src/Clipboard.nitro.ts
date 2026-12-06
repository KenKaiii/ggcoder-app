import { iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/Clipboard'

/** The system clipboard (copy a code block, paste a pairing link). */
@iOS({ language: 'swift', implementation: { className: 'HybridClipboard' } })
export declare class Clipboard extends HybridObject {
  static getString(): string | undefined
  static setString(text: string): void
}
