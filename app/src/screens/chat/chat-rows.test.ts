import { describe, expect, test } from 'bun:test'
import ask from '../../store/fixtures/ask-and-plan.json'
import hooks from '../../store/fixtures/hooks.json'
import lifecycle from '../../store/fixtures/lifecycle.json'
import simple from '../../store/fixtures/simple-reply.json'
import tools from '../../store/fixtures/tools-and-subagents.json'
import { reduceSession, type SessionEvent } from '../../store/session'
import { emptySession, type SessionView } from '../../store/types'
import { onlyWithheldChanged, rowsFor, RowsCache } from './chat-rows'

const NOW = 5_000_000
const rows = (v: SessionView) => JSON.stringify(rowsFor(v.items, v.queued.messages, v.running, v.kenRunning, 0, 0, NOW).rows)

describe('chat rows', () => {
  test('a pass is skipped only when it would draw the same rows', () => {
    let skipped = 0
    for (const events of [simple, tools, ask, hooks, lifecycle] as SessionEvent[][]) {
      let v = emptySession('s')
      events.forEach((e, i) => {
        const next = reduceSession(v, e, 1000 + i * 100)
        if (onlyWithheldChanged(v.items, next.items, next.running, next.kenRunning) && v.running === next.running && v.kenRunning === next.kenRunning) {
          skipped++
          expect(rows(next)).toBe(rows(v))
        }
        v = next
      })
    }
    expect(skipped).toBeGreaterThan(0)
  })

  test('a streamed word builds nothing; a new row or the run ending does', () => {
    const cache = new RowsCache()
    let v = reduceSession(emptySession('s'), { type: 'run_start', data: {} }, 1)
    v = reduceSession(v, { type: 'text_delta', data: { text: 'Hel' } }, 2)
    expect(cache.update(v.items, v.queued.messages, v.running, v.kenRunning, 0, 0)).not.toBeNull()
    v = reduceSession(v, { type: 'text_delta', data: { text: 'lo' } }, 3)
    expect(cache.update(v.items, v.queued.messages, v.running, v.kenRunning, 0, 0)).toBeNull()
    v = reduceSession(v, { type: 'tool_call_start', data: { toolCallId: 't', name: 'bash', args: {} } }, 4)
    expect(cache.update(v.items, v.queued.messages, v.running, v.kenRunning, 0, 0)).not.toBeNull()
    const ended = reduceSession(v, { type: 'run_end', data: {} }, 5)
    expect(cache.update(ended.items, ended.queued.messages, ended.running, ended.kenRunning, 0, 0)!.rows.some((r) => r.type === 'assistant')).toBe(true)
  })
})
