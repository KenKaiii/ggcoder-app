import { describe, expect, test } from 'bun:test'
import { arrivals, finalReplies, gapLabel, gapWords, startLabel, timeMarkers, whenLabel, withheldReplies, workedLines } from './turn'
import type { Item } from './types'

const at = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(y, mo, d, h, mi).getTime()
const NOW = at(2026, 11, 9, 15)

describe('whenLabel', () => {
  test('today, yesterday, then a date', () => {
    expect(whenLabel(at(2026, 11, 9, 9, 41), NOW)).toBe('9:41 AM')
    expect(whenLabel(at(2026, 11, 9, 0, 5), NOW)).toBe('12:05 AM')
    expect(whenLabel(at(2026, 11, 9, 12, 0), NOW)).toBe('12:00 PM')
    expect(whenLabel(at(2026, 11, 8, 21, 41), NOW)).toBe('Yesterday 9:41 PM')
    expect(whenLabel(at(2026, 11, 1, 21, 41), NOW)).toBe('Tue 1 Dec, 9:41 PM')
  })
  test('gap words', () => {
    expect(gapWords(30_000)).toBe('1 minute later')
    expect(gapWords(3 * 3_600_000)).toBe('3 hours later')
    expect(gapWords(2 * 86_400_000)).toBe('2 days later')
    expect(startLabel(at(2026, 11, 9, 9, 41), NOW).long).toBe('Started 9:41 AM')
    expect(gapLabel(at(2026, 11, 9, 6, 41), at(2026, 11, 9, 9, 41), NOW)).toEqual({ long: '3 hours later · 9:41 AM', short: '9:41 AM' })
  })
})

describe('turn rows', () => {
  const tools = (id: number, turnMs?: number): Item => ({ kind: 'tools', id, tools: [{ toolCallId: `c${id}`, name: 'bash', args: { command: 'ls' }, status: 'done' }], ...(turnMs !== undefined ? { turnMs } : {}) })
  const items: Item[] = [
    { kind: 'user', id: 1, text: 'hi', at: at(2026, 11, 9, 9) },
    tools(2),
    { kind: 'assistant', id: 3, text: 'a', at: at(2026, 11, 9, 9, 1) },
    tools(4, 12_000),
    { kind: 'assistant', id: 5, text: 'done', at: at(2026, 11, 9, 9, 2) },
    { kind: 'user', id: 6, text: 'again', at: at(2026, 11, 9, 12) },
    { kind: 'assistant', id: 7, text: 'b', at: at(2026, 11, 9, 12, 1) },
    tools(8, 3_000),
  ]
  test('the time closes each turn; the live turn waits', () => {
    expect([...finalReplies(items, false)]).toEqual([[5, at(2026, 11, 9, 9, 2)], [8, at(2026, 11, 9, 12, 1)]])
    expect([...finalReplies(items, true)]).toEqual([[5, at(2026, 11, 9, 9, 2)]])
  })
  test('worked line under the final reply, not on a block that ends the turn', () => {
    expect([...workedLines(items, finalReplies(items, false))]).toEqual([[5, 'Worked for 12s · ran 2 commands']])
  })
  test('markers: started, then 2h+ gaps', () => {
    const m = timeMarkers(items, NOW)
    expect(m.get(1)?.long).toBe('Started 9:00 AM')
    expect(m.get(6)?.long).toBe('3 hours later · 12:00 PM')
    expect(m.size).toBe(2)
  })
  test('a new day earns a marker under 2h', () => {
    const m = timeMarkers([
      { kind: 'user', id: 1, text: 'a', at: at(2026, 11, 8, 23, 30) },
      { kind: 'user', id: 2, text: 'b', at: at(2026, 11, 9, 0, 10) },
    ], NOW)
    expect(m.get(2)?.long).toBe('40 minutes later · 12:10 AM')
  })
})

describe('marker art', () => {
  test('matches the desktop settled frame', async () => {
    const label = { long: '3 hours later · 9:41 AM', short: '9:41 AM' }
    const a = (await import('./turn')).markerArt(40, label)
    expect(a.left + a.text + a.right).toBe('╶─────  3 hours later · 9:41 AM  ──────╴')
    expect((await import('./turn')).markerArt(20, label).text).toBe('9:41 AM')
  })
})

test('queued bubbles find their queue entries by text, in order', async () => {
  const { queueIdsForBubbles } = await import('./turn')
  const items: Item[] = [
    { kind: 'user', id: 1, text: 'a', queued: true },
    { kind: 'user', id: 2, text: 'a', queued: true },
    { kind: 'user', id: 3, text: 'b', queued: true },
    { kind: 'user', id: 4, text: 'c' },
  ]
  const ids = queueIdsForBubbles(items, [{ id: 'q1', text: 'a', delivering: true }, { id: 'q2', text: 'a' }, { id: 'q3', text: 'b' }])
  expect([...ids]).toEqual([[2, 'q2'], [3, 'q3']])
})

describe('withheldReplies', () => {
  const user: Item = { kind: 'user', id: 1, text: 'hi' }
  const writing: Item = { kind: 'assistant', id: 2, text: 'Look', live: true }
  const written: Item = { kind: 'assistant', id: 2, text: 'Looking now.' }
  const tools = { kind: 'tools', id: 3, tools: [] } as unknown as Item

  test('a reply being written is not shown', () => {
    expect([...withheldReplies([user, writing], true, false)]).toEqual([2])
  })
  test('a finished reply that is the newest item waits for what follows or the end of the run', () => {
    expect([...withheldReplies([user, written], true, false)]).toEqual([2])
    expect([...withheldReplies([user, written, tools], true, false)]).toEqual([])
    expect([...withheldReplies([user, written], false, false)]).toEqual([])
  })
  test('once the run is over everything shows, even a reply cut off mid-word', () => {
    expect([...withheldReplies([user, writing], false, false)]).toEqual([])
  })
  test('a reply from Ken waits only while he is writing it', () => {
    const ken: Item = { kind: 'ken', id: 4, text: 'Hm', live: true }
    expect([...withheldReplies([user, ken], false, true)]).toEqual([4])
    expect([...withheldReplies([user, { kind: 'ken', id: 4, text: 'Hm.' }], false, true)]).toEqual([])
  })
})

describe('arrivals', () => {
  test('nothing has arrived on the first pass', () => {
    expect(arrivals(null, [1, 2, 3])).toEqual([])
  })
  test('rows added at the tail have arrived', () => {
    expect(arrivals([1, 2], [1, 2, 3])).toEqual([3])
    expect(arrivals([1, 2], [1, 2, 3, 4])).toEqual([3, 4])
    expect(arrivals([], [1])).toEqual([1])
  })
  test('history loaded above, and rows that were already there, have not', () => {
    expect(arrivals([5, 6], [1, 2, 5, 6])).toEqual([])
    expect(arrivals([1, 2, 3], [1, 2, 3])).toEqual([])
  })
  test('a whole thread loading at once is not an arrival', () => {
    expect(arrivals([], [1, 2, 3, 4, 5])).toEqual([])
  })
})
