/** Cascadia's advance, in em, at GGText's code size (mono runs draw at 0.92 of the font size). */
export const MONO_ADVANCE = (1200 / 2048) * 0.92

/**
 * Mono text's longest line at `pt`, in points. The layout engine never widens a scroll view's content
 * to fit it, so a sideways scroller's content is given this width.
 */
export function monoWidth(text: string, pt: number): number {
  let longest = 0
  for (const line of text.split('\n')) longest = Math.max(longest, Array.from(line).length)
  return Math.ceil(longest * MONO_ADVANCE * pt)
}
