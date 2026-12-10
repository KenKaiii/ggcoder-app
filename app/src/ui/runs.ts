import { processColor } from 'nitro-ui-renderer'
import type { TextRun } from 'app-ggtext'
import type { Run } from '../markdown/parse'

/** Markdown runs (plus optional colours) as GGText runs. */
export function toTextRuns(runs: readonly (Run & { color?: string; face?: number[] })[], scale = 1): TextRun[] {
  return runs.map((r) => ({
    text: r.text,
    bold: r.bold ?? false,
    italic: r.italic ?? false,
    code: r.code ?? false,
    strike: r.strike ?? false,
    scale,
    ...(r.color ? { color: processColor(r.color) } : {}),
    ...(r.link ? { link: r.link } : {}),
    ...(r.face ? { face: r.face } : {}),
  }))
}

/** Monospace runs in one colour each (ASCII art, code blocks). */
export function monoRuns(parts: readonly { text: string; color?: string }[]): TextRun[] {
  return parts.map((p) => ({
    text: p.text,
    bold: false,
    italic: false,
    code: true,
    strike: false,
    scale: 1,
    ...(p.color ? { color: processColor(p.color) } : {}),
  }))
}
