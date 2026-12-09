// A reply's table as a grid (desktop .md-table): column widths from the longest cell,
// and whether it's a comparison (every option cell ✓ or —).
import { parseInline, runsText } from './parse'

export const COLUMN_MIN = 64
export const COLUMN_MAX = 240
/** A cell's side padding, both sides together. */
export const CELL_PAD = 20

export type CellMark = 'yes' | 'no' | null

export interface TableLayout {
  /** Each column's width in points. */
  widths: number[]
  /** Every option cell is ✓ or —: marks take colour and the option columns centre. */
  comparison: boolean
  columns: number
}

/** What a cell reads as, without its Markdown marks. */
export const cellText = (cell: string): string => runsText(parseInline(cell))

/** The desktop's isComparisonTable: three or more columns, and every option cell ✓ or —. */
export function isComparisonTable(header: readonly string[], rows: readonly (readonly string[])[]): boolean {
  return header.length >= 3 && rows.length > 0 && rows.every((row) => row.slice(1).every((cell) => cell === '✓' || cell === '—'))
}

export const cellMark = (text: string): CellMark => (text === '✓' ? 'yes' : text === '—' ? 'no' : null)

/**
 * Column widths from the longest cell at `charWidth` points a character, clamped to
 * 64–240pt; a cell wider than its column wraps between words.
 */
export function tableLayout(rows: readonly (readonly string[])[], charWidth: number): TableLayout {
  const columns = Math.max(0, ...rows.map((r) => r.length))
  const texts = rows.map((r) => Array.from({ length: columns }, (_, c) => cellText(r[c] ?? '').trim()))
  const widths = Array.from({ length: columns }, (_, c) => {
    const longest = Math.max(0, ...texts.map((r) => r[c]!.length))
    return Math.round(Math.min(COLUMN_MAX, Math.max(COLUMN_MIN, longest * charWidth + CELL_PAD)))
  })
  const [header = [], ...body] = texts
  return { widths, comparison: isComparisonTable(header, body), columns }
}
