// When the chat shows a turn's time, its "Worked for …" and a time marker.
// Ported from the desktop (gg-app/src/time-marker.ts); change both together.
// Rows without a time never trigger a marker: no marker beats a wrong one.
import { workedFor } from './tool-summary'
import type { Item, QueuedMessage, ToolsItem } from './types'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
/** A gap this long or longer between messages earns a marker. */
export const MARKER_GAP_MS = 2 * HOUR

export interface TimeLabel {
  /** The full words, also the marker's spoken name. */
  long: string
  /** Just the time, for a column too narrow for the words. */
  short: string
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// The desktop's en-US clock, spelled out: the phone's JS engine may lack full Intl.
function clock(d: Date): string {
  const h = d.getHours() % 12 || 12
  return `${h}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'AM' : 'PM'}`
}

/** `9:41 AM`, `Yesterday 9:41 PM` or `Mon 1 Dec, 9:41 PM`. */
export function whenLabel(at: number, now: number): string {
  const d = new Date(at)
  const today = new Date(now)
  if (sameDay(d, today)) return clock(d)
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  if (sameDay(d, yesterday)) return `Yesterday ${clock(d)}`
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}, ${clock(d)}`
}

/** Minutes under an hour, hours under a day, then days. */
export function gapWords(ms: number): string {
  const later = (n: number, unit: string): string => `${n} ${unit}${n === 1 ? '' : 's'} later`
  if (ms < HOUR) return later(Math.max(1, Math.round(ms / MIN)), 'minute')
  if (ms < DAY) return later(Math.max(1, Math.round(ms / HOUR)), 'hour')
  return later(Math.max(1, Math.round(ms / DAY)), 'day')
}

export function startLabel(at: number, now: number): TimeLabel {
  const when = whenLabel(at, now)
  return { long: `Started ${when}`, short: when }
}

export function gapLabel(prev: number, next: number, now: number): TimeLabel {
  const when = whenLabel(next, now)
  return { long: `${gapWords(next - prev)} · ${when}`, short: when }
}

function timeOf(item: Item): number | undefined {
  if (item.kind !== 'user' && item.kind !== 'assistant') return undefined
  return typeof item.at === 'number' && Number.isFinite(item.at) ? item.at : undefined
}

/**
 * Where each turn's time goes, keyed by row id, valued by the time of GG's last
 * reply before your next message: under that reply, or a tool block after it.
 * The live turn waits until the run ends, since a later row may still follow.
 */
export function finalReplies(items: readonly Item[], running: boolean): Map<number, number | undefined> {
  const out = new Map<number, number | undefined>()
  let row: number | undefined
  let at: number | undefined
  for (const item of items) {
    if (item.kind === 'assistant') {
      row = item.id
      at = item.at
    } else if (item.kind === 'tools' && row !== undefined) row = item.id
    else if (item.kind === 'user' && row !== undefined) {
      out.set(row, at)
      row = undefined
    }
  }
  if (row !== undefined && !running) out.set(row, at)
  return out
}

/**
 * Replies the chat doesn't show yet. A reply is shown whole, never as it is written: one still being
 * written waits, and so does a finished one that is the run's newest item, until something follows it
 * or the run ends. So the final reply lands in the same frame the working line leaves.
 */
export function withheldReplies(items: readonly Item[], running: boolean, kenRunning: boolean): Set<number> {
  const out = new Set<number>()
  const last = items[items.length - 1]
  for (const item of items) {
    if (item.kind === 'assistant' && running && (item.live === true || item === last)) out.add(item.id)
    else if (item.kind === 'ken' && kenRunning && item.live === true) out.add(item.id)
  }
  return out
}

/** More rows than this at once is a thread loading, not a message arriving. */
const ARRIVAL_BATCH = 3

/**
 * The rows that have just arrived at the chat's tail since the last pass, by id. None on the first
 * pass (`before` is null), for history loaded above, or for a whole thread loading at once.
 */
export function arrivals(before: readonly number[] | null, now: readonly number[]): number[] {
  if (before === null) return []
  const had = new Set(before)
  let tail = now.length
  while (tail > 0 && !had.has(now[tail - 1]!)) tail--
  return now.length - tail > ARRIVAL_BATCH ? [] : now.slice(tail)
}

/**
 * "Worked for …" under each turn's final reply, keyed by its id: the run's time
 * (on its last tool block) and every tool the turn used. A turn that ends on
 * its tool block keeps the line on that block instead.
 */
export function workedLines(items: readonly Item[], finals: ReadonlyMap<number, number | undefined>): Map<number, string> {
  const out = new Map<number, string>()
  let tools: ToolsItem['tools'][number][] = []
  let turnMs: number | undefined
  for (const item of items) {
    if (item.kind === 'user') {
      tools = []
      turnMs = undefined
    } else if (item.kind === 'tools') {
      for (const tool of item.tools) tools.push(tool)
      if (item.turnMs !== undefined) turnMs = item.turnMs
    } else if (item.kind === 'assistant' && finals.has(item.id) && turnMs !== undefined) {
      out.set(item.id, workedFor(turnMs, tools))
    }
  }
  return out
}

/**
 * The marker above each user row that earns one, keyed by item id: `Started …`
 * above the first message, and `… later` above a message sent 2 hours or more
 * after the previous timed row, or on a new day.
 */
export function timeMarkers(items: readonly Item[], now: number): Map<number, TimeLabel> {
  const out = new Map<number, TimeLabel>()
  let prev: number | undefined
  let sawUser = false
  for (const item of items) {
    const at = timeOf(item)
    if (item.kind === 'user') {
      if (at !== undefined) {
        if (!sawUser) out.set(item.id, startLabel(at, now))
        else if (prev !== undefined && at >= prev && (at - prev >= MARKER_GAP_MS || !sameDay(new Date(prev), new Date(at)))) out.set(item.id, gapLabel(prev, at, now))
      }
      sawUser = true
    }
    if (at !== undefined) prev = prev === undefined ? at : Math.max(prev, at)
  }
  return out
}

// ── The marker's rule (time-marker.ts markerLayout, settled Decode frame) ──

const MIN_COLS = 12
const GAP_CELLS = 2

/** `╶────  3 hours later · 9:41 AM  ────╴` across `cols` cells: just the time when the words don't fit. */
export function markerArt(cols: number, label: TimeLabel): { left: string; text: string; right: string } {
  const c = Math.max(MIN_COLS, Math.floor(cols))
  const fits = (s: string): boolean => c >= s.length + 2 * (GAP_CELLS + 3)
  const text = fits(label.long) ? label.long : label.short
  const nL = Math.max(0, Math.floor((c - text.length - 2 * GAP_CELLS) / 2))
  const nR = Math.max(0, c - text.length - 2 * GAP_CELLS - nL)
  const gap = ' '.repeat(GAP_CELLS)
  const left = nL > 0 ? '╶' + '─'.repeat(nL - 1) : ''
  const right = nR > 0 ? '─'.repeat(nR - 1) + '╴' : ''
  // Too narrow even for the time: the frame is cut at `c` cells, as on the desktop.
  const all = (left + gap + text + gap + right).slice(0, c)
  const ls = left.length + GAP_CELLS
  return { left: all.slice(0, ls), text: all.slice(ls, ls + text.length), right: all.slice(ls + text.length) }
}

/**
 * The queue entry behind each queued bubble, for cancelling it from the bubble
 * (desktop queued-bubble.ts): matched by text, in order. An entry already
 * handed to the agent gets no id.
 */
export function queueIdsForBubbles(items: readonly Item[], queue: readonly QueuedMessage[]): Map<number, string> {
  const ids = new Map<number, string>()
  if (queue.length === 0) return ids
  const byText = new Map<string, QueuedMessage[]>()
  for (const message of queue) {
    const same = byText.get(message.text)
    if (same) same.push(message)
    else byText.set(message.text, [message])
  }
  const seen = new Map<string, number>()
  for (const item of items) {
    if (item.kind !== 'user' || !item.queued) continue
    const index = seen.get(item.text) ?? 0
    seen.set(item.text, index + 1)
    const message = byText.get(item.text)?.[index]
    if (message && !message.delivering) ids.set(item.id, message.id)
  }
  return ids
}
