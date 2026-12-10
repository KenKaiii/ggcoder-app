import { describe, expect, test } from 'bun:test'
import { memoryAge, memoryLine, memoryNeedsCheck, parseMemorySnapshot } from './play-memory'

const now = new Date('2026-12-10T00:00:00Z')
const m = (kind: string, confirmedAt: string, extra: Record<string, unknown> = {}) => ({ id: 'm', text: 'Use pnpm', kind, createdAt: confirmedAt, confirmedAt, ...extra })

describe('captain memory', () => {
  test('reads a snapshot, refusing anything malformed', () => {
    const snap = parseMemorySnapshot({ channel: [m('rule', '2026-12-01T00:00:00Z')], shared: [], channelMax: 40, sharedMax: 20 })
    expect(snap?.channel[0]?.kind).toBe('rule')
    expect(parseMemorySnapshot({ channel: [m('nope', '2026-12-01')], shared: [], channelMax: 1, sharedMax: 1 })).toBeNull()
    expect(parseMemorySnapshot({ channel: [] })).toBeNull()
  })

  test('says how old an entry is, and when an ageing one gets re-checked', () => {
    expect(memoryAge('2026-12-10T00:00:00Z', now)).toBe('today')
    expect(memoryAge('2026-12-01T00:00:00Z', now)).toBe('9d')
    expect(memoryAge('2026-11-01T00:00:00Z', now)).toBe('5w')
    expect(memoryNeedsCheck(m('lesson', '2026-10-01T00:00:00Z') as never, now)).toBe(true)
    expect(memoryNeedsCheck(m('rule', '2026-10-01T00:00:00Z') as never, now)).toBe(false)
    expect(memoryLine(m('fact', '2026-12-08T00:00:00Z', { expiresAt: '2027-01-01' }) as never, now)).toBe('Fact, until 2027-01-01')
  })
})
