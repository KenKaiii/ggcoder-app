import { describe, expect, test } from 'bun:test'
import { parseBlocks } from './parse'
import { BLOCK_GAP, ITEM_GAP, ITEM_STEP, ITEM_TEXT, READ_LEADING, gapBefore, proseRuns, segmentBlocks } from './prose'

describe('prose segments', () => {
  test('paragraphs, headings and bullets share a view; code, tables, quotes and step rows stand alone', () => {
    const blocks = parseBlocks('# Title\n\nSome text.\n\n- one\n- two\n\n```ts\nx\n```\n\nAfter.\n\n1. step\n2. step\n\n> quoted\n\nEnd.')
    const segs = segmentBlocks(blocks)
    expect(segs.map((s) => (s.kind === 'prose' ? `prose×${s.blocks.length}@${s.at}` : `${s.block.type}@${s.at}`))).toEqual(['prose×4@0', 'code@4', 'prose×1@5', 'item@6', 'item@7', 'quote@8', 'prose×1@9'])
  })

  test('prose and standalone blocks share the thread spacing without a leading gap', () => {
    const blocks = parseBlocks('Start\n\n```ts\nx\n```\n\n> quote\n\n---\n\n- first\n- second\n\nEnd')
    expect(blocks.map((block, i) => gapBefore(blocks[i - 1], block))).toEqual([0, 16, 16, 16, 16, 8, 16])
    const last = segmentBlocks(blocks).at(-1)
    if (last?.kind !== 'prose') throw new Error('expected prose')
    const runs = proseRuns(last.blocks)
    expect(runs.find((r) => r.text === 'first')).toMatchObject({ gapBefore: 0, leading: READ_LEADING })
    expect(runs.find((r) => r.text === 'second')).toMatchObject({ gapBefore: 8, leading: READ_LEADING })
    expect(runs.find((r) => r.text === 'End')).toMatchObject({ gapBefore: 16, leading: READ_LEADING })
  })

  test('one text: a newline ends each block, gaps and indents ride on the runs', () => {
    const [seg] = segmentBlocks(parseBlocks('## Found\n\nFirst *para*.\n\n- a\n  - nested\n- [x] done'))
    if (seg?.kind !== 'prose') throw new Error('expected prose')
    const runs = proseRuns(seg.blocks)
    expect(runs.map((r) => r.text).join('')).toBe('Found\nFirst para.\n•\ta\n•\tnested\n☑\tdone')
    const of = (text: string) => runs.find((r) => r.text === text)!
    expect(of('Found')).toMatchObject({ bold: true, scale: 1.18, heading: 2, gapBefore: 0 })
    expect(of('First ')).toMatchObject({ scale: 1, gapBefore: BLOCK_GAP })
    expect(of('a')).toMatchObject({ gapBefore: BLOCK_GAP, firstIndent: 0, indent: ITEM_TEXT })
    expect(of('nested')).toMatchObject({ gapBefore: ITEM_GAP, firstIndent: ITEM_STEP, indent: ITEM_STEP + ITEM_TEXT })
    expect(runs.filter((r) => r.marker).map((r) => r.text)).toEqual(['•\t', '•\t', '☑\t'])
    // Each block's closing newline carries that block's own shape, so the next paragraph's gap isn't doubled.
    expect(runs[runs.findIndex((r) => r.text === 'Found') + 1]).toMatchObject({ text: '\n', heading: 2 })
  })

  test('a break inside a block is a line separator, never a new paragraph', () => {
    const [seg] = segmentBlocks([{ type: 'paragraph', runs: [{ text: 'line one\nline two' }] }])
    if (seg?.kind !== 'prose') throw new Error('expected prose')
    expect(proseRuns(seg.blocks)[0]!.text).toBe('line one line two')
  })
})
