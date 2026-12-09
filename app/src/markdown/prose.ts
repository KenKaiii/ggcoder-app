// Prose blocks that share one text view. A reply's paragraphs, headings and bullets each cost a native
// text view (about 2ms to make, fill and measure); a run of them drawn as one view, with paragraph
// styles for the gaps and indents, costs one.
import type { Block, Run } from './parse'

/** The reply's reading measure (desktop .assistant-text): 1.7 line height, a 1em gap between blocks, half that between bullets. */
export const READ_LEADING = 1.7
export const HEADING_LEADING = 1.3
export const BLOCK_GAP = 15
export const ITEM_GAP = 7
/** A nested item steps in this far a level; its text starts this far past its marker. */
export const ITEM_STEP = 16
export const ITEM_TEXT = 24

/** A top-level numbered item: drawn as a step row (desktop .markdown > ol > li). */
export const isStep = (b: Block | undefined): boolean => b?.type === 'item' && b.ordered && !b.task && b.depth === 0

/** The room above a block: steps sit flush between their hairlines; a list's items sit closer than blocks. */
export function gapBefore(prev: Block | undefined, cur: Block): number {
  if (!prev) return 0
  if (isStep(prev) && isStep(cur)) return 0
  const inList = (b: Block) => b.type === 'item' || (b.type === 'code' && b.inItem === true)
  return inList(prev) && inList(cur) && !isStep(cur) ? ITEM_GAP : BLOCK_GAP
}

type ProseBlock = Extract<Block, { type: 'paragraph' | 'heading' | 'item' }>

/** Text that draws as plain styled lines: a paragraph, a heading, or a list item that isn't a step row. */
export const isProse = (b: Block): b is ProseBlock => b.type === 'paragraph' || b.type === 'heading' || (b.type === 'item' && !isStep(b))

/** A reply's blocks in drawing order: runs of prose together, every other block on its own. `at` is the (first) block's index. */
export type Segment = { kind: 'prose'; at: number; blocks: ProseBlock[] } | { kind: 'block'; at: number; block: Block }

export function segmentBlocks(blocks: readonly Block[]): Segment[] {
  const out: Segment[] = []
  blocks.forEach((b, i) => {
    const last = out[out.length - 1]
    if (!isProse(b)) out.push({ kind: 'block', at: i, block: b })
    else if (last?.kind === 'prose') last.blocks.push(b)
    else out.push({ kind: 'prose', at: i, blocks: [b] })
  })
  return out
}

/** A run of merged prose: the markdown run, and its paragraph's shape. */
export interface ProseRun extends Run {
  /** A list marker: drawn dim. */
  marker?: true
  scale: number
  leading: number
  /** Points above its paragraph. */
  gapBefore: number
  indent?: number
  firstIndent?: number
  heading?: number
}

const headingScale = (level: number): number => (level <= 1 ? 1.3 : level === 2 ? 1.18 : 1.08)

/**
 * One text for a run of prose blocks: a newline ends each block, a line separator stands for a break
 * inside one (so its paragraph's gap isn't repeated), and each run carries its paragraph's gap, indent
 * and line height.
 */
export function proseRuns(blocks: readonly ProseBlock[]): ProseRun[] {
  const out: ProseRun[] = []
  blocks.forEach((b, k) => {
    const gap = k === 0 ? 0 : gapBefore(blocks[k - 1], b)
    const shape =
      b.type === 'heading'
        ? { scale: headingScale(b.level), leading: HEADING_LEADING, gapBefore: gap, heading: b.level }
        : b.type === 'item'
          ? { scale: 1, leading: READ_LEADING, gapBefore: gap, firstIndent: b.depth * ITEM_STEP, indent: b.depth * ITEM_STEP + ITEM_TEXT }
          : { scale: 1, leading: READ_LEADING, gapBefore: gap }
    if (b.type === 'item') {
      const bullet = b.task ? (b.done ? '☑' : '☐') : b.ordered ? `${b.marker.replace(/[.)]$/, '')}.` : '•'
      out.push({ text: `${bullet}\t`, marker: true, ...shape })
    }
    for (const r of b.runs) out.push({ ...r, text: r.text.replace(/\n/g, ' '), ...(b.type === 'heading' ? { bold: true } : {}), ...shape })
    if (k < blocks.length - 1) out.push({ text: '\n', ...shape })
  })
  return out
}
