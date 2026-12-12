import { describe, expect, test } from 'bun:test'
import ask from '../../store/fixtures/ask-and-plan.json'
import hooks from '../../store/fixtures/hooks.json'
import lifecycle from '../../store/fixtures/lifecycle.json'
import simple from '../../store/fixtures/simple-reply.json'
import tools from '../../store/fixtures/tools-and-subagents.json'
import { reduceSession, type SessionEvent } from '../../store/session'
import { emptySession, type SessionView } from '../../store/types'
import type { OpenSession } from '../../store/app'
import { createChatSelector, onlyWithheldChanged, rowsFor, RowsCache } from './chat-rows'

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

test('chat snapshots match full rows and controls through streams, interruptions and session switches', () => {
  const select = createChatSelector()
  const controls = (v: SessionView) => ({
    asks: v.items.filter(i => i.kind === 'ask'), running: v.running, ken: v.kenRunning, state: v.state,
    work: v.workState, run: v.runState, plan: v.planProgress, review: v.autopilotReviewing,
    start: v.runStartedAt, kenStart: v.kenStartedAt, sending: v.sendingAt, queue: v.queued,
  })
  const interrupted = ['run_start', 'text_delta', 'text_delta', 'retry', 'text_delta', 'max_turns', 'run_end',
    'ken_run_start', 'ken_text_delta', 'ken_text_delta', 'ken_run_end'].map(type => ({ type, data: { text: 'word' } }))
  let skipped = 0
  for (const events of [simple, tools, ask, hooks, lifecycle, interrupted] as SessionEvent[][]) {
    let current: OpenSession = { key: 'a', sessionId: 's', sessionPath: null, mode: 'code', cwd: '/p', opening: false, error: null, view: emptySession('s') }
    let last = select(current)
    events.forEach((event, i) => {
      current = { ...current, view: reduceSession(current.view, event, 1000 + i) }
      const drawn = select(current)!
      expect(select(current)).toBe(drawn)
      expect(rows(drawn.view)).toEqual(rows(current.view))
      expect(controls(drawn.view)).toEqual(controls(current.view))
      if (drawn === last) skipped++
      last = drawn
    })
    for (const change of [{ key: 'b' }, { opening: true }, { error: 'offline' }, { sessionId: 'new' }]) {
      current = { ...current, ...change }
      expect(select(current)).toBe(current)
    }
    expect(select(undefined)).toBeUndefined()
  }
  expect(skipped).toBeGreaterThan(0)
})
