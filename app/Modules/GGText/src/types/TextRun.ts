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
  /** Space above this run's paragraph, in points: several blocks of prose share one view. */
  gapBefore?: number
  /** Where its paragraph's lines start, in points, and its first line (a list marker hangs there). */
  indent?: number
  firstIndent?: number
  /** Its paragraph's line height as a multiple of the font size, instead of the view's. */
  leading?: number
  /**
   * An agent named in the text: the run draws as a chip, this face then its name. The face's circles
   * fit a 16-point box: x, y and radius in points, then 0xRRGGBB, four numbers each.
   */
  face?: number[]
  /** A heading's level, for assistive tech. */
  heading?: number
}
