// The chat's rows from a session's items (Chat.tsx), free of the native list so it can be tested and benched.
import type { createListDataSource } from 'nitro-ui-renderer'
import type { OpenSession } from '../../store/app'
import { activeChatErrorId } from '../../store/notice-copy'
import { planOutcomes } from '../../store/plan-steps'
import { finalReplies, queueIdsForBubbles, timeMarkers, withheldReplies, workedLines, type TimeLabel } from '../../store/turn'
import type { Item, QueuedMessage } from '../../store/types'
import type { RowExtra, TurnEnd } from './rows'

export type ItemData = { item: Item; turn: TurnEnd | undefined; extra: RowExtra | undefined }
/** Each kind of item is its own row type, so a recycled cell gets a row shaped like its last one. */
export type ItemType = 'user' | 'assistant' | 'tools' | 'item'
export type Rows = {
  [K in ItemType]: ItemData
} & {
  time: { label: TimeLabel }
  /** `folded`: the chat's last row ends in its own time lane, so the working line's slot can fold away. */
  live: { tick: number; folded: boolean }
}
export type Row = Parameters<ReturnType<typeof createListDataSource<Rows>>['replaceData']>[0][number]

const itemType = (item: Item): ItemType => (item.kind === 'user' || item.kind === 'assistant' || item.kind === 'tools' ? item.kind : 'item')

export function rowsFor(items: readonly Item[], queue: readonly QueuedMessage[], running: boolean, kenRunning: boolean, tick: number, anchor: number, now = Date.now()) {
  const rows: Row[] = []
  const markers = timeMarkers(items, now)
  const finals = finalReplies(items, running)
  const worked = workedLines(items, finals)
  const errorId = activeChatErrorId(items)
  const outcomes = planOutcomes(items)
  const queueIds = queueIdsForBubbles(items, queue)
  // Replies show whole: one still being written has no row yet, and the working line speaks for it.
  const withheld = withheldReplies(items, running, kenRunning)
  const ids: number[] = []
  for (const item of items) {
    if (withheld.has(item.id)) continue
    const label = markers.get(item.id)
    if (label) rows.push({ type: 'time', key: `t${item.id}`, data: { label } })
    const turn: TurnEnd | undefined = finals.has(item.id) ? { worked: worked.get(item.id), at: finals.get(item.id) } : undefined
    // Tool calls take no row: the working line speaks for them. One that ends its turn leaves the turn's foot.
    if (item.kind === 'tools' && (turn === undefined || item.endedAt === undefined)) continue
    const outcome = outcomes.get(item.id)
    const queueId = queueIds.get(item.id)
    const extra: RowExtra | undefined = item.kind === 'error' ? { errorActive: item.id === errorId } : outcome ? { planOutcome: outcome } : queueId ? { queueId } : undefined
    rows.push({ type: itemType(item), key: String(item.id), data: { item, turn, extra } })
    ids.push(item.id)
  }
  const last = items[items.length - 1]
  const folded = items.length === 0 || (last !== undefined && finals.get(last.id) !== undefined)
  // A new key re-pins the list to its newest row (after a send, or on opening).
  rows.push({ type: 'live', key: `live${anchor}`, data: { tick, folded } })
  return { rows, ids, withheld }
}

/** Whether the item at `i` has no row yet: a reply still being written (withheldReplies). */
function withheldAt(items: readonly Item[], i: number, running: boolean, kenRunning: boolean): boolean {
  const item = items[i]!
  if (item.kind === 'assistant') return running && (item.live === true || i === items.length - 1)
  return item.kind === 'ken' && kenRunning && item.live === true
}

/**
 * Whether `next` draws the same rows as `prev`: the only items that changed are replies still being
 * written, before and after, with the same id and time. A streamed word changes nothing on screen.
 */
export function onlyWithheldChanged(prev: readonly Item[], next: readonly Item[], running: boolean, kenRunning: boolean): boolean {
  if (prev === next) return true
  if (prev.length !== next.length) return false
  for (let i = next.length - 1; i >= 0; i--) {
    const a = prev[i]!
    const b = next[i]!
    if (a === b) continue
    if (a.id !== b.id || a.kind !== b.kind) return false
    if (a.kind === 'assistant' && b.kind === 'assistant' && a.at !== b.at) return false
    if (!withheldAt(prev, i, running, kenRunning) || !withheldAt(next, i, running, kenRunning)) return false
  }
  return true
}

/** The last rows built, so a pass whose inputs draw the same rows is skipped (null). */
export class RowsCache {
  private last: { items: readonly Item[]; queue: readonly QueuedMessage[]; running: boolean; kenRunning: boolean; tick: number; anchor: number } | null = null

  update(items: readonly Item[], queue: readonly QueuedMessage[], running: boolean, kenRunning: boolean, tick: number, anchor: number): ReturnType<typeof rowsFor> | null {
    const last = this.last
    const same = last !== null && last.queue === queue && last.running === running && last.kenRunning === kenRunning && last.tick === tick && last.anchor === anchor && onlyWithheldChanged(last.items, items, running, kenRunning)
    this.last = { items, queue, running, kenRunning, tick, anchor }
    return same ? null : rowsFor(items, queue, running, kenRunning, tick, anchor)
  }
}

// Keep the last drawn snapshot; the store still accumulates the complete reply and run bookkeeping.
export function createChatSelector() {
  let last: OpenSession | undefined
  return (next: OpenSession | undefined) => {
    if (last === next) return last
    if (last && next && last.key === next.key && last.sessionId === next.sessionId && last.sessionPath === next.sessionPath &&
        last.cwd === next.cwd && last.mode === next.mode && last.chatAgent === next.chatAgent && last.play === next.play &&
        last.opening === next.opening && last.error === next.error) {
      const a = last.view
      const b = next.view
      if (a.running === b.running && a.kenRunning === b.kenRunning && a.runState === b.runState && a.workState === b.workState &&
          a.state === b.state && a.queued === b.queued && a.planProgress === b.planProgress && a.autopilotReviewing === b.autopilotReviewing &&
          a.runStartedAt === b.runStartedAt && a.kenStartedAt === b.kenStartedAt && a.sendingAt === b.sendingAt &&
          onlyWithheldChanged(a.items, b.items, b.running, b.kenRunning)) return last
    }
    last = next
    return next
  }
}
