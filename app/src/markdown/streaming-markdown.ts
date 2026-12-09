// A streaming reply's tail made safe to render as markdown (the desktop's streaming-markdown.ts), so
// the reader sees formatting from the first letter instead of raw syntax that later snaps into place.
// Only the unfinished end is touched, and only while streaming:
//  1. Close what is open: `**bold`, `*italic`, `` `code ``, `~~strike`, and a half-written `[link](`
//     (pointing at an inert placeholder until its address lands). Code fences are left alone.
//  2. Hold back a table that has no `|---|` line yet.
//  3. Hold back a last line that is so far only a block marker (`-`, `1.`, `##`, `>`).
//  4. Hold back a short, bare line standing alone until its next line shows what it is.

/** Where an unfinished link points: Markdown opens only http(s), so this is inert. */
export const INCOMPLETE_LINK = 'gg:incomplete-link'

export function displayStreamingMarkdown(text: string): string {
  return closeOpenMarks(holdBackPendingTable(holdBackPendingHeading(holdBackPendingMarker(text))))
}

const FENCE_LINE = /^\s*(```|~~~)/

/**
 * Closes the inline marks left open at the end of the last paragraph (the desktop does this with
 * `remend`). A marker with nothing after it yet is held back rather than closed on nothing.
 */
export function closeOpenMarks(text: string): string {
  const lines = text.split('\n')
  let fenceOpen = false
  let from = 0
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    if (FENCE_LINE.test(line)) fenceOpen = !fenceOpen
    if (FENCE_LINE.test(line) || line.trim() === '') from = i + 1
  }
  if (fenceOpen || from >= lines.length) return text
  const head = lines.slice(0, from).join('\n')
  const tail = closeInline(lines.slice(from).join('\n'))
  return from === 0 ? tail : `${head}\n${tail}`
}

type Open = { mark: string; at: number }

function closeInline(seg: string): string {
  const stack: Open[] = []
  let link: { at: number; depth: number } | null = null
  let url: { at: number } | null = null
  const toggle = (mark: string, at: number) => {
    const open = stack.findLastIndex((o) => o.mark === mark)
    if (open === -1) stack.push({ mark, at })
    else stack.splice(open, 1)
  }
  for (let i = 0; i < seg.length; ) {
    const ch = seg[i]!
    if (url) {
      if (ch === ')') {
        url = null
        link = null
      }
      i++
      continue
    }
    if (ch === '\\') {
      i += 2
      continue
    }
    if (ch === '`') {
      const ticks = /^`+/.exec(seg.slice(i))![0]
      const end = seg.indexOf(ticks, i + ticks.length)
      if (end === -1) {
        // Everything after an unclosed tick is code: close it, then what was open before it.
        if (!seg.slice(i + ticks.length).trim()) return finish(seg.slice(0, i), stack)
        return finish(seg, stack, ticks)
      }
      i = end + ticks.length
      continue
    }
    const two = seg.slice(i, i + 2)
    if (two === '**' || two === '__' || two === '~~') {
      toggle(two, i)
      i += 2
      continue
    }
    if (ch === '*' || ch === '_') {
      const prev = seg[i - 1] ?? ' '
      const next = seg[i + 1] ?? ' '
      const open = stack.some((o) => o.mark === ch)
      const intraword = ch === '_' && /\w/.test(prev) && /\w/.test(next)
      if (!intraword && (open ? !/\s/.test(prev) : !/\s/.test(next))) toggle(ch, i)
      i++
      continue
    }
    if (ch === '[' && !link && seg[i - 1] !== '!') {
      link = { at: i, depth: stack.length }
      i++
      continue
    }
    if (ch === ']' && link) {
      if (seg[i + 1] === '(') {
        url = { at: i + 1 }
        i += 2
        continue
      }
      // At the very end, its address may be next; anywhere else it was only a bracket.
      if (i + 1 < seg.length) link = null
      i++
      continue
    }
    i++
  }
  if (link) {
    const label = seg.slice(link.at + 1, url ? url.at - 1 : undefined).replace(/\]$/, '')
    const outer = stack.filter((o) => o.at < link!.at)
    if (!label.trim()) return finish(seg.slice(0, link.at), outer)
    return finish(`${seg.slice(0, link.at)}[${closeInline(label)}](${INCOMPLETE_LINK})`, outer)
  }
  return finish(seg, stack)
}

/** Appends closers for what is open, newest first, before any trailing space; drops openers with nothing after them. */
function finish(seg: string, stack: readonly Open[], code = ''): string {
  let body = seg.replace(/\s+$/, '')
  const space = seg.slice(body.length)
  let closers = code
  for (let k = stack.length - 1; k >= 0; k--) {
    const o = stack[k]!
    if (!code && o.at + o.mark.length >= body.length) {
      body = body.slice(0, o.at).replace(/\s+$/, '')
      continue
    }
    closers += o.mark
  }
  return closers || body.length < seg.trimEnd().length ? body + closers + (closers ? space : '') : seg
}

/**
 * The text minus a final line that a `---` / `===` underline could still turn
 * into a heading: a line standing on its own (a blank line or the start of the
 * reply above it, nothing written after it yet) that looks like a title: short,
 * and not ending like a sentence. Lines that start a list, heading, quote,
 * table or fence are already what they are. This holds the line while it is
 * still being typed too: a network gap after 'Summary' used to show it as
 * text, and the `---` arriving a moment later rebuilt it as a heading.
 */
export function holdBackPendingHeading(text: string): string {
  const body = text.replace(/\n+$/, '')
  const cut = body.lastIndexOf('\n')
  const last = body.slice(cut + 1)
  if (!last.trim() || /^\s{0,3}([-*+>#|]|\d{1,9}[.)]|```|~~~)/.test(last)) return text
  if (last.trim().length > 60 || /[.!?:;,)`*_]$/.test(last.trim())) return text
  // Title-shaped: a few words, no sentence punctuation inside ('Summary',
  // 'Next steps'). A sentence still being typed ('Got it, here's what') is not
  // held, or it would vanish for the length of every network gap.
  if (last.trim().split(/\s+/).length > 4 || /[,;:—–'"`*_[(]/.test(last)) return text
  // A single-line paragraph with a blank line above it. Not the reply's own
  // first line: an underline there is all but unheard of, and holding it would
  // keep the first words of every reply waiting for a line break.
  if (cut < 0 || body.slice(0, cut).split('\n').pop()?.trim()) return text
  let fenceOpen = false
  for (const line of body.slice(0, Math.max(cut, 0)).split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fenceOpen = !fenceOpen
  }
  return fenceOpen ? text : body.slice(0, Math.max(cut, 0))
}

/** A line that, so far, is nothing but the start of a list, heading or quote. */
const MARKER_ONLY = /^ {0,3}(?:[-*+=_]+|\d{1,9}[.)]?|#{1,6}|>)\s*$/

/**
 * Drop a trailing line that is only a block marker so far. Only the line still
 * being written (no newline after it) is considered, and never inside an open
 * code fence.
 */
export function holdBackPendingMarker(text: string): string {
  const cut = text.lastIndexOf('\n')
  const last = text.slice(cut + 1)
  if (!MARKER_ONLY.test(last)) return text
  let fenceOpen = false
  for (const line of text.slice(0, cut + 1).split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fenceOpen = !fenceOpen
  }
  return fenceOpen ? text : text.slice(0, Math.max(cut, 0))
}

/**
 * A line that starts like a table row. Only a leading `|` counts: that is how
 * models write tables, and a looser rule (any `a | b`) would hold back ordinary
 * prose such as 'use a || b'.
 */
const TABLE_ROW = /^\s*\|/
/** A complete `|---|:--:|` line: one dash run per column of the header. */
function isDelimiterFor(header: string, line: string): boolean {
  if (!/^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(line)) return false
  const cells = (row: string): number =>
    row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').length
  return cells(line) >= cells(header)
}

/**
 * Drop a trailing run of table-looking lines that has no delimiter row yet,
 * plus a half-written delimiter row itself. A table already under way (its
 * delimiter is in) keeps all its rows; its last row simply grows. Code blocks
 * are skipped: a `|` inside a fence is code, not a table.
 */
export function holdBackPendingTable(text: string): string {
  const lines = text.split('\n')
  // Inside an open code fence nothing is a table.
  let fenceOpen = false
  for (const line of lines) if (/^\s*(```|~~~)/.test(line)) fenceOpen = !fenceOpen
  if (fenceOpen) return text

  // A newline typed after the header row doesn't make it any less pending.
  let end = lines.length
  while (end > 0 && (lines[end - 1] ?? '').trim() === '') end--
  let start = end
  while (start > 0 && TABLE_ROW.test(lines[start - 1] ?? '')) start--
  if (start === end) return text
  const run = lines.slice(start, end)
  // A delimiter with a dash run for every header column means a real table:
  // show it. A half-typed one (`|---|--` under three columns) still waits, or
  // the header would flash as a paragraph of pipes and then turn into a table.
  if (run.length >= 3 || (run.length === 2 && isDelimiterFor(run[0] ?? '', run[1] ?? ''))) {
    return text
  }
  return lines.slice(0, start).join('\n').replace(/\n+$/, '')
}
