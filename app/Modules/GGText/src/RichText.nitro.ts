import { iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'
import type { TextRun } from './types/TextRun'

export * from '#nitro/RichText'

/**
 * Styled, selectable text: markdown paragraphs, headings, inline code and
 * links in one native text view, sized to its content.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridRichText' } })
export declare class RichText extends View {
  public constructor()
  runs: TextRun[]
  /** Body size in points; headings scale from it. */
  fontSize: number
  /** Line height as a multiple of each run's size; 0 uses the font's own. */
  lineHeightMultiple: number
  /** 0xRRGGBBAA. */
  color: number
  linkColor: number
  codeBackground: number
  /** Font asset for code runs (an imported .ttf); undefined uses the system monospace. */
  monoFont?: string
  /** Long-press selection and copy. */
  selectable: boolean
  /** 0 for no limit. */
  numberOfLines: number
  onLinkPress?: (url: string) => void
  /** Text added while on wipes in word by word, left to right, cooling from `heatColor` (a streaming reply). */
  ink: boolean
  /** 0xRRGGBBAA: the colour a fresh word lands in. */
  heatColor: number
}
