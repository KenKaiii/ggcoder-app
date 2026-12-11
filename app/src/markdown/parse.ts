// Markdown to blocks of styled runs, for GGText. Covers what agents write:
// headings, paragraphs, lists, quotes, fenced code, rules, tables, images and math.
import { dollarEnd, mathClose, texToText } from './tex'

export interface Run {
  text: string
  bold?: boolean
  italic?: boolean
  code?: boolean
  strike?: boolean
  link?: string
  /** `@name` in a reply: an agent's name, shown as a chip when it's someone in the room (desktop rehype-mentions). */
  mention?: string
}

export type Block =
  | { type: 'paragraph'; runs: Run[] }
  | { type: 'heading'; level: number; runs: Run[] }
  | { type: 'item'; ordered: boolean; marker: string; depth: number; task?: boolean; done?: boolean; runs: Run[] }
  | { type: 'quote'; runs: Run[] }
  /** `inItem`: indented under a list item, so the list carries on past it. `filename`: from the fence's info (```ts title=app.ts). */
  | { type: 'code'; lang: string; text: string; open: boolean; inItem?: true; filename?: string }
  /** A formula on its own (`$$…$$`, `\[…\]`): `text` is null when the phone can't read the TeX. */
  | { type: 'math'; tex: string; text: string | null }
  | { type: 'image'; alt: string; src: string }
  | { type: 'rule' }
  | { type: 'table'; rows: string[][] }

const FENCE = /^(\s*)(`{3,}|~{3,})\s*([\w+#.-]*)(?:[ \t]+([^`]*?))?\s*$/
/** A block that is only `$$…$$` or `\[…\]`, both delimiters present: a finished formula. */
const WHOLE_MATH = /^\s*(\$\$|\\\[)([\s\S]*?)(\$\$|\\\])\s*$/
const IMAGE = /!\[([^\]\n]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/
const QUOTE = /^\s{0,3}>\s?(.*)$/
const TABLE_SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/

/**
 * A code fence's filename from its info after the language (desktop fenceFilename): `title=…` or
 * `file=…`, or a bare word that looks like a path (`main.py`, `src/app.ts`). Options such as
 * `showLineNumbers` or `{1,3}` aren't names.
 */
export function fenceFilename(meta: string | undefined): string | undefined {
  if (!meta) return undefined
  const trimmed = meta.trim()
  const keyed = /^(?:title|file(?:name)?)=/i.test(trimmed)
  const name = trimmed.replace(/^(?:title|file(?:name)?)=/i, '').replace(/^(["'])(.*)\1$/, '$2').trim()
  if (!name) return undefined
  if (keyed) return name
  return /^[^\s{}=]*[./\\][^\s{}=]*$/.test(name) && /\w/.test(name) ? name : undefined
}

/**
 * `\(…\)` and `\[…\]` holding only plain words are escaped brackets in prose (`\[WIP\]`), not
 * math: markdown shows them as `[WIP]`. Short letters (`\(x\)`, `\(ab\)`, `\(n - k\)`) are still
 * math; prose has a word of three letters or more.
 */
export function isProseBrackets(tex: string): boolean {
  return /^\p{L}[\p{L}\s.,;:'!?-]*$/u.test(tex) && /\p{L}{3,}/u.test(tex)
}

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
    // Images sit in paragraphs in markdown; here each is a block of its own.
    const text = para.join('\n')
    let at = 0
    for (const m of text.matchAll(IMAGE)) {
      const before = text.slice(at, m.index).trim()
      if (before) blocks.push({ type: 'paragraph', runs: parseInline(before) })
      blocks.push({ type: 'image', alt: m[1]!.trim(), src: m[2]! })
      at = m.index + m[0].length
    }
    const rest = text.slice(at).trim()
    if (rest) blocks.push({ type: 'paragraph', runs: parseInline(at === 0 ? text : rest) })
    para = []
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const fence = FENCE.exec(line)
    const indent = fence?.[1]!.replace(/\t/g, '    ').length ?? 0
    // Four spaces in starts a fence only under a list item (an indented code block otherwise).
    const inItem = indent >= 2 && para.length === 0 && blocks[blocks.length - 1]?.type === 'item'
    if (fence && (indent <= 3 || inItem)) {
      flush()
      const marker = fence[2]!
      const outdent = new RegExp(`^[ \\t]{0,${indent}}`)
      const body: string[] = []
      let closed = false
      for (i++; i < lines.length; i++) {
        const l = lines[i]!
        if (l.trim().startsWith(marker[0]!.repeat(marker.length)) && l.trim().replace(/[`~]/g, '') === '') {
          closed = true
          break
        }
        body.push(l.replace(outdent, ''))
      }
      const filename = fenceFilename(fence[4])
      blocks.push({ type: 'code', lang: fence[3] ?? '', text: body.join('\n'), open: !closed, ...(inItem ? { inItem: true as const } : {}), ...(filename ? { filename } : {}) })
      continue
    }
    // A formula on lines of its own: `$$…$$` or `\[…\]`, once its closing delimiter has arrived.
    if (para.length === 0 && /^\s*(\$\$|\\\[)/.test(line)) {
      const close = /^\s*\$\$/.test(line) ? '$$' : '\\]'
      let end = -1
      for (let j = i; j < lines.length && j < i + 200; j++) {
        const from = j === i ? line.indexOf(close === '$$' ? '$$' : '\\[') + 2 : 0
        if (lines[j]!.indexOf(close, from) !== -1) {
          end = j
          break
        }
        if (j > i && !lines[j]!.trim()) break
      }
      const whole = end === -1 ? null : WHOLE_MATH.exec(lines.slice(i, end + 1).join('\n'))
      if (whole && whole[2]!.trim() && (whole[1] === '$$') === (whole[3] === '$$') && !(whole[1] !== '$$' && isProseBrackets(whole[2]!.trim()))) {
        const tex = whole[2]!.trim()
        blocks.push({ type: 'math', tex, text: texToText(tex) })
        i = end
        continue
      }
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
  return numberLists(blocks)
}

/**
 * Ordered items numbered as markdown shows them: from the list's first number, one up each
 * item, so `1. 1. 1.` reads 1, 2, 3. A code block under an item keeps its list going; any other
 * block ends it, and a list after it starts from its own first number (`4.` stays 4).
 */
function numberLists(blocks: Block[]): Block[] {
  let counts: (number | undefined)[] = []
  for (const b of blocks) {
    if (b.type === 'code' && b.inItem) continue
    if (b.type !== 'item') {
      counts = []
      continue
    }
    counts.length = b.depth + 1
    if (!b.ordered) {
      counts[b.depth] = undefined
      continue
    }
    const written = parseInt(b.marker, 10)
    const n = counts[b.depth] === undefined ? written : counts[b.depth]! + 1
    counts[b.depth] = n
    b.marker = `${n}${b.marker.slice(-1)}`
  }
  return blocks
}

/** `@name` as a whole word: not part of a path, address or package (`a@b.com`, `@scope/pkg`). */
const MENTION_RE = /@(\p{L}[\p{L}\p{N}_-]*[\p{L}\p{N}_]|\p{L})(?![\p{L}\p{N}_@/-]|\.[\p{L}\p{N}_])/uy

const URL_RE = /(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"\]])/y
const INLINE_IMAGE = /!\[([^\]\n]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/y
const INLINE_LINK = /\[([^\]\n]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/y
const AUTOLINK = /<(https?:\/\/[^>\s]+)>/y
/** Characters that can start inline markup; a run of anything else is plain text. */
const SPECIAL = new Set(['\\', '$', '`', '!', '[', '<', '@', 'h', '*', '_', '~'])
/** `h` only matters where a bare URL could start: at the start, or after a space or `(`. */
const startsMarkup = (src: string, i: number): boolean => {
  const ch = src[i]!
  if (ch === 'h') return i === 0 || /[\s(]/.test(src[i - 1]!)
  return SPECIAL.has(ch)
}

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
    if (last && !extra.code && !extra.link && !extra.mention && !last.code && !last.link && !last.mention && last.bold === run.bold && last.italic === run.italic && last.strike === run.strike) {
      last.text += text
    } else runs.push(run)
  }
  const flushBuf = () => {
    emit(buf)
    buf = ''
  }
  /** A sticky pattern's match starting exactly at `i`. */
  const at = (re: RegExp, i: number): RegExpExecArray | null => {
    re.lastIndex = i
    return re.exec(src)
  }
  // Which emphasis markers have a partner later, so a lone `*` stays literal.
  const closes = (marker: string, from: number) => src.indexOf(marker, from) !== -1

  // Math as Unicode; TeX the phone can't read stays as written, as code (desktop MathFormula).
  const math = (tex: string, raw: string) => {
    flushBuf()
    const text = texToText(tex)
    emit(text ?? raw, text === null ? { code: true } : {})
  }

  for (let i = 0; i < src.length; ) {
    const ch = src[i]!
    // Plain text up to the next character that could start markup: copied in one go.
    if (!startsMarkup(src, i)) {
      let j = i + 1
      while (j < src.length && !startsMarkup(src, j)) j++
      buf += src.slice(i, j)
      i = j
      continue
    }
    if (ch === '\\' && (src[i + 1] === '(' || src[i + 1] === '[')) {
      const close = src[i + 1] === '(' ? '\\)' : '\\]'
      const end = mathClose(src, i + 2, close)
      const tex = end === -1 ? '' : src.slice(i + 2, end).trim()
      if (tex && !isProseBrackets(tex)) {
        math(tex, src.slice(i, end + 2))
        i = end + 2
        continue
      }
    }
    if (ch === '$') {
      if (src[i + 1] === '$') {
        const end = mathClose(src, i + 2, '$$')
        const tex = end === -1 ? '' : src.slice(i + 2, end).trim()
        if (tex) {
          math(tex, `$$${tex}$$`)
          i = end + 2
          continue
        }
        buf += '$$'
        i += 2
        continue
      }
      const end = dollarEnd(src, i + 1)
      if (end !== -1) {
        math(src.slice(i + 1, end), src.slice(i, end + 1))
        i = end + 1
        continue
      }
    }
    if (ch === '\\' && i + 1 < src.length && /[\\`*_~[\]()#>|!-]/.test(src[i + 1]!)) {
      buf += src[i + 1]
      i += 2
      continue
    }
    if (ch === '`') {
      let n = i + 1
      while (src[n] === '`') n++
      const ticks = src.slice(i, n)
      const end = src.indexOf(ticks, i + ticks.length)
      if (end !== -1) {
        flushBuf()
        emit(src.slice(i + ticks.length, end).replace(/^ (.+) $/, '$1'), { code: true })
        i = end + ticks.length
        continue
      }
    }
    if (ch === '!' && src[i + 1] === '[') {
      // An image inside a list item or quote: a link to it, named by its alt text.
      const m = at(INLINE_IMAGE, i)
      if (m) {
        flushBuf()
        emit(m[1]!.trim() || 'image', { link: m[2]! })
        i += m[0].length
        continue
      }
    }
    if (ch === '[') {
      const m = at(INLINE_LINK, i)
      if (m) {
        flushBuf()
        for (const r of parseInline(m[1]!)) emit(r.text, { link: m[2]!, ...(r.code ? { code: true } : {}) })
        i += m[0].length
        continue
      }
    }
    if (ch === '<') {
      const m = at(AUTOLINK, i)
      if (m) {
        flushBuf()
        emit(m[1]!, { link: m[1]! })
        i += m[0].length
        continue
      }
    }
    // At the start, after a space, or just inside emphasis (`**@Pip**`).
    if (ch === '@' && (i === 0 || /\s/.test(src[i - 1]!) || (buf === '' && /[*_~]/.test(src[i - 1]!)))) {
      const m = at(MENTION_RE, i)
      if (m) {
        flushBuf()
        emit(m[0], { mention: m[1]! })
        i += m[0].length
        continue
      }
    }
    if (ch === 'h' && (i === 0 || /[\s(]/.test(src[i - 1]!))) {
      const m = at(URL_RE, i)
      if (m) {
        flushBuf()
        emit(m[1]!, { link: m[1]! })
        i += m[1]!.length
        continue
      }
    }
    if (src.startsWith('**', i) || src.startsWith('__', i)) {
      const marker = src.slice(i, i + 2)
      if (style.bold || closes(marker, i + 2)) {
        flushBuf()
        style.bold = !style.bold
        i += 2
        continue
      }
    }
    if (src.startsWith('~~', i) && (style.strike || closes('~~', i + 2))) {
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
