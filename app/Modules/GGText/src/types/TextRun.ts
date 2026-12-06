/** One stretch of text with one style, in a RichText paragraph. */
export interface TextRun {
  text: string
  bold: boolean
  italic: boolean
  /** Inline code: the mono font on the code background. */
  code: boolean
  strike: boolean
  /** Size relative to the view's base font size (1 for body, more for headings). */
  scale: number
  /** 0xRRGGBBAA; undefined uses the view's color. */
  color?: number
  /** Tapping the run opens this. */
  link?: string
}
