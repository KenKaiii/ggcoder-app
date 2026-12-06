// Markdown to blocks of styled runs, for GGText. Covers what agents write:
// headings, paragraphs, lists, quotes, fenced code, rules and tables.

export interface Run {
  text: string
  bold?: boolean
  italic?: boolean
  code?: boolean
  strike?: boolean
  link?: string
}

export type Block =
  | { type: 'paragraph'; runs: Run[] }
  | { type: 'heading'; level: number; runs: Run[] }
  | { type: 'item'; ordered: boolean; marker: string; depth: number; task?: boolean; done?: boolean; runs: Run[] }
  | { type: 'quote'; runs: Run[] }
  | { type: 'code'; lang: string; text: string; open: boolean }
  | { type: 'rule' }
  | { type: 'table'; rows: string[][] }

const FENCE = /^(\s{0,3})(`{3,}|~{3,})\s*([\w+#.-]*)\s*$/
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/
const QUOTE = /^\s{0,3}>\s?(.*)$/
const TABLE_SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/

const splitRow = (line: string): string[] =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replace(/\\\|/g, '|'))

export function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  let para: string[] = []
  const flush = () => {
    if (para.length === 0) return
    blocks.push({ type: 'paragraph', runs: parseInline(para.join('\n')) })
    para = []
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const fence = FENCE.exec(line)
    if (fence) {
      flush()
      const marker = fence[2]!
      const body: string[] = []
      let closed = false
      for (i++; i < lines.length; i++) {
        const l = lines[i]!
        if (l.trim().startsWith(marker[0]!.repeat(marker.length)) && l.trim().replace(/[`~]/g, '') === '') {
          closed = true
          break
        }
        body.push(l)
      }
      blocks.push({ type: 'code', lang: fence[3] ?? '', text: body.join('\n'), open: !closed })
      continue
    }
    if (!line.trim()) {
      flush()
      continue
    }
    const heading = HEADING.exec(line)
    if (heading) {
      flush()
      blocks.push({ type: 'heading', level: heading[1]!.length, runs: parseInline(heading[2]!) })
      continue
    }
    if (RULE.test(line) && !(para.length > 0 && /^\s*-+\s*$/.test(line))) {
      flush()
      blocks.push({ type: 'rule' })
      continue
    }
    if (line.includes('|') && TABLE_SEP.test(lines[i + 1] ?? '')) {
      flush()
      const rows = [splitRow(line)]
      for (i += 2; i < lines.length && lines[i]!.includes('|') && lines[i]!.trim(); i++) rows.push(splitRow(lines[i]!))
      i--
      blocks.push({ type: 'table', rows })
      continue
    }
    const quote = QUOTE.exec(line)
    if (quote) {
      flush()
      const body = [quote[1]!]
      while (i + 1 < lines.length && QUOTE.test(lines[i + 1]!)) body.push(QUOTE.exec(lines[++i]!)![1]!)
      blocks.push({ type: 'quote', runs: parseInline(body.join('\n')) })
      continue
    }
    const item = ITEM.exec(line)
    if (item) {
      flush()
      const depth = Math.floor(item[1]!.replace(/\t/g, '    ').length / 2)
      const marker = item[2]!
      let text = item[3]!
      // Continuation lines indented under the item belong to it.
      while (i + 1 < lines.length && /^\s{2,}\S/.test(lines[i + 1]!) && !ITEM.test(lines[i + 1]!) && !FENCE.test(lines[i + 1]!)) {
        text += `\n${lines[++i]!.trim()}`
      }
      const task = /^\[([ xX])\]\s+/.exec(text)
      blocks.push({
        type: 'item',
        ordered: /\d/.test(marker),
        marker,
        depth,
        ...(task ? { task: true, done: task[1] !== ' ' } : {}),
        runs: parseInline(task ? text.slice(task[0].length) : text),
      })
      continue
    }
    para.push(line)
  }
  flush()
  return blocks
}

const URL_RE = /^(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"\]])/

/** Inline markdown to runs; unmatched markers stay as literal text. */
export function parseInline(src: string): Run[] {
  const runs: Run[] = []
  const style = { bold: false, italic: false, strike: false }
  let buf = ''
  const emit = (text: string, extra: Partial<Run> = {}) => {
    if (!text) return
    const run: Run = { text }
    if (style.bold) run.bold = true
    if (style.italic) run.italic = true
    if (style.strike) run.strike = true
    Object.assign(run, extra)
    const last = runs[runs.length - 1]
    if (last && !extra.code && !extra.link && !last.code && !last.link && last.bold === run.bold && last.italic === run.italic && last.strike === run.strike) {
      last.text += text
    } else runs.push(run)
  }
  const flushBuf = () => {
    emit(buf)
    buf = ''
  }
  // Which emphasis markers have a partner later, so a lone `*` stays literal.
  const closes = (marker: string, from: number) => src.indexOf(marker, from) !== -1

  for (let i = 0; i < src.length; ) {
    const ch = src[i]!
    const rest = src.slice(i)
    if (ch === '\\' && i + 1 < src.length && /[\\`*_~[\]()#>|!-]/.test(src[i + 1]!)) {
      buf += src[i + 1]
      i += 2
      continue
    }
    if (ch === '`') {
      const ticks = /^`+/.exec(rest)![0]
      const end = src.indexOf(ticks, i + ticks.length)
      if (end !== -1) {
        flushBuf()
        emit(src.slice(i + ticks.length, end).replace(/^ (.+) $/, '$1'), { code: true })
        i = end + ticks.length
        continue
      }
    }
    if (ch === '[') {
      const m = /^\[([^\]\n]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/.exec(rest)
      if (m) {
        flushBuf()
        for (const r of parseInline(m[1]!)) emit(r.text, { link: m[2]!, ...(r.code ? { code: true } : {}) })
        i += m[0].length
        continue
      }
    }
    if (ch === '<') {
      const m = /^<(https?:\/\/[^>\s]+)>/.exec(rest)
      if (m) {
        flushBuf()
        emit(m[1]!, { link: m[1]! })
        i += m[0].length
        continue
      }
    }
    if (ch === 'h' && (i === 0 || /[\s(]/.test(src[i - 1]!))) {
      const m = URL_RE.exec(rest)
      if (m) {
        flushBuf()
        emit(m[1]!, { link: m[1]! })
        i += m[1]!.length
        continue
      }
    }
    if (rest.startsWith('**') || rest.startsWith('__')) {
      const marker = rest.slice(0, 2)
      if (style.bold || closes(marker, i + 2)) {
        flushBuf()
        style.bold = !style.bold
        i += 2
        continue
      }
    }
    if (rest.startsWith('~~') && (style.strike || closes('~~', i + 2))) {
      flushBuf()
      style.strike = !style.strike
      i += 2
      continue
    }
    if (ch === '*' || ch === '_') {
      const prev = src[i - 1] ?? ' '
      const next = src[i + 1] ?? ' '
      // `_` inside words (snake_case) is literal.
      const intraword = ch === '_' && /\w/.test(prev) && /\w/.test(next)
      const opens = !style.italic && !/\s/.test(next) && closes(ch, i + 1)
      const closing = style.italic && !/\s/.test(prev)
      if (!intraword && (opens || closing)) {
        flushBuf()
        style.italic = !style.italic
        i += 1
        continue
      }
    }
    buf += ch
    i++
  }
  flushBuf()
  return runs
}

/** The plain text of runs (for accessibility, copy and search). */
export const runsText = (runs: readonly Run[]): string => runs.map((r) => r.text).join('')
