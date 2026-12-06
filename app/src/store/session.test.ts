import { describe, expect, test } from 'bun:test'
import ask from './fixtures/ask-and-plan.json'
import hooks from './fixtures/hooks.json'
import lifecycle from './fixtures/lifecycle.json'
import simple from './fixtures/simple-reply.json'
import tools from './fixtures/tools-and-subagents.json'
import { itemsFromHistory, type HistoryEntry } from './history'
import { addShellRow, addUserMessage, answerAsk, closePlanReview, reduceSession, type SessionEvent } from './session'
import { emptySession, type Item, type SessionView } from './types'

function play(events: SessionEvent[], start = emptySession('s1'), t0 = 1000, step = 100): SessionView {
  return events.reduce((s, e, i) => reduceSession(s, e, t0 + i * step), start)
}
const kinds = (s: SessionView) => s.items.map((i) => i.kind)
const only = <K extends Item['kind']>(s: SessionView, kind: K) => s.items.filter((i): i is Extract<Item, { kind: K }> => i.kind === kind)

describe('session reducer', () => {
  test('a plain reply streams into one bubble and ends with a summary', () => {
    const mid = play(simple.slice(0, 4))
    expect(mid.running).toBe(true)
    expect(mid.thinkingSince).toBe(null)
    const live = only(mid, 'assistant')[0]!
    expect(live).toMatchObject({ text: 'Hello', live: true })
    expect(live.marks).toEqual([{ from: 0, at: 1300 }])

    const s = play(simple)
    expect(kinds(s)).toEqual(['assistant'])
    expect(only(s, 'assistant')[0]).toEqual({ kind: 'assistant', id: 1, text: 'Hello there, Ken.', at: 1300 })
    expect(s.running).toBe(false)
    expect(s.contextTokens).toBe(3900)
    expect(s.status).toBe('Response ready in 1s · ↓ 40 tokens')
    expect(s.state?.thinkingLevel).toBe('high')
  })

  test('tools stay in the live strip; sub-agents and images get rows; a new turn starts a new bubble', () => {
    const during = play(tools.slice(0, 11))
    expect(during.liveTools.map((t) => [t.name, t.status])).toEqual([
      ['bash', 'done'],
      ['subagent', 'done'],
      ['subagent', 'done'],
    ])
    const group = only(during, 'subagent_group')[0]!
    expect(group.agents).toEqual([
      { toolCallId: 's1', agentName: 'scout', status: 'done', activities: ['grep flaky'], toolUseCount: 3, durationMs: 9000 },
      { toolCallId: 's2', agentName: 'owl', status: 'error', activities: [], toolUseCount: 0 },
    ])
    expect(kinds(play(tools.slice(0, 12)))).toContain('generating_image')

    const s = play(tools)
    expect(kinds(s)).toEqual(['assistant', 'subagent_group', 'images', 'assistant'])
    expect(only(s, 'images')[0]!.images).toEqual([{ src: 'data:image/png;base64,iVBORw0K', path: '/tmp/c.png' }])
    expect(s.liveTools).toEqual([])
    expect(s.tokens).toBe(50)
    // Not Anthropic: output tokens count toward the shared window.
    expect(s.contextTokens).toBe(230)
  })

  test('questions, plan mode and the plan review follow the desktop rules', () => {
    const asked = play(ask.slice(0, 9))
    expect(kinds(asked)).toEqual(['plan', 'assistant', 'ask'])
    expect(only(asked, 'ask')[0]).toMatchObject({ prompt: { id: 'q1' }, deferred: true })
    // A plain run_end leaves the question answerable; the review waits for plan_review.
    expect(only(asked, 'ask')[0]!.cancelled).toBeUndefined()
    expect(asked.planReview).toBeNull()
    expect(play(ask.slice(0, 10)).planReview).toEqual({ planPath: '/p/.gg/plans/x.md', content: '# Plan\n## Steps\n1. a\n2. b' })

    const s = play(ask)
    const asks = only(s, 'ask')
    expect(asks.map((a) => [a.prompt.id, a.cancelled === true])).toEqual([
      ['q1', true],
      ['q2', false],
    ])
    expect(s.planReview?.content).toBe('# Plan')
  })

  test("an accepted plan's reset keeps its decision row, and only that reset", () => {
    const review = play([{ type: 'plan_review', data: { planPath: '/p/plan.md', content: '# Plan' } }], addUserMessage(emptySession('s1'), { text: 'plan it' }, 900))
    const accepted = reduceSession(closePlanReview(review, 'accepted'), { type: 'session_reset', data: { planTotal: 1 } }, 2000)
    expect(accepted.items).toMatchObject([{ kind: 'plan_decision', decision: 'accepted' }])
    expect(accepted.planProgress.total).toBe(1)
    const later = reduceSession(accepted, { type: 'session_reset', data: {} }, 3000)
    expect(later.items).toEqual([])
  })

  test('an armed hook holds the draft, and a firing hook throws it away', () => {
    const s = play(hooks)
    // The hook discards the whole live bubble (the narration shared it), as on the desktop,
    // and the held better answer paints once the hook disarms.
    expect(only(s, 'assistant').map((a) => a.text)).toEqual(['Better final answer'])
    expect(kinds(s)).toEqual(['hook', 'assistant', 'hook', 'info'])
    expect(only(s, 'hook').map((h) => h.hook)).toEqual(['ideal', 'loop_break'])
    expect(only(s, 'info')[0]!.text).toContain('no-todo')
    const beforeHook = play(hooks.slice(0, 5))
    expect(only(beforeHook, 'assistant').map((a) => a.text)).toEqual(['Narration before tools. '])
    expect(beforeHook.run.held).toBe('Draft final answer')
  })

  test('queue, compaction, PR cards, errors, stop and reset', () => {
    let s = play(lifecycle.slice(0, 1))
    s = addUserMessage(s, { text: 'also this' }, 5)
    expect(only(s, 'user')[0]!.queued).toBe(true)
    s = play(lifecycle.slice(1, 6), s)
    expect(only(s, 'user')[0]!.queued).toBe(true)
    expect(only(s, 'compaction')).toEqual([{ kind: 'compaction', id: 2, status: 'done', originalCount: 80, newCount: 12 }])
    s = play(lifecycle.slice(6, 9), s)
    expect(only(s, 'user')[0]!.queued).toBe(false)
    expect(only(s, 'pr_card').map((c) => c.after)).toEqual(['ship'])
    s = play(lifecycle.slice(9, 14), s)
    expect(only(s, 'security')[0]).toMatchObject({ rule: 'secrets', target: '.env' })
    expect(only(s, 'error')[0]).toMatchObject({ headline: 'Anthropic is overloaded', guidance: 'Try again in a minute.' })
    expect(s.status).toBe('Stopped')
    expect(only(s, 'info').at(-1)!.text).toBe('You stopped this run with the Stop button.')
    s = play(lifecycle.slice(14), s)
    expect(s.items).toEqual([])
    expect(s.state?.sessionPath).toBe('/s/new.jsonl')
    expect(s.state?.sessionTitle).toBeUndefined()
    expect(s.planProgress).toEqual({ total: 3, completed: [] })
  })

  test('a cancelled run closes open questions and marks sub-agents aborted', () => {
    const s = play([
      { type: 'run_start', data: {} },
      { type: 'tool_call_start', data: { toolCallId: 'a', name: 'subagent', args: {} } },
      { type: 'ask_user', data: { id: 'q', questions: [{ id: 'x', question: '?', kind: 'text' }] } },
      { type: 'run_end', data: { cancelled: true } },
    ])
    expect(only(s, 'ask')[0]!.cancelled).toBe(true)
    expect(only(s, 'subagent_group')[0]).toMatchObject({ aborted: true, agents: [{ status: 'error' }] })
  })

  test('answers fill a card until every question has one', () => {
    let s = play([{ type: 'ask_user', data: { id: 'q', questions: [{ id: 'a', question: 'A?', kind: 'text' }, { id: 'b', question: 'B?', kind: 'confirm' }] } }])
    s = answerAsk(s, 'q', { a: 'one' })
    expect(only(s, 'ask')[0]).toMatchObject({ answers: { a: 'one' } })
    expect(only(s, 'ask')[0]!.sent).toBeUndefined()
    s = answerAsk(s, 'q', { b: 'Yes' })
    expect(only(s, 'ask')[0]!.sent).toBe(true)
  })

  test('the phone`s own ! command streams its output', () => {
    let s = addShellRow(emptySession('s'), 'r1', 'ls')
    s = play([
      { type: 'shell_output', data: { id: 'r1', chunk: 'a\n' } },
      { type: 'shell_output', data: { id: 'other', chunk: 'not ours' } },
      { type: 'shell_end', data: { id: 'r1', exitCode: 0, durationMs: 12 } },
    ], s)
    expect(only(s, 'shell')[0]).toMatchObject({ output: 'a\n', status: 'done', exitCode: 0, durationMs: 12 })
  })

  test('Ken streams into his own bubble; unknown frames change nothing', () => {
    const base = emptySession('s')
    expect(reduceSession(base, { type: 'trophies', data: {} }, 0)).toBe(base)
    const s = play([
      { type: 'ken_run_start', data: {} },
      { type: 'ken_text_delta', data: { text: 'Ship ' } },
      { type: 'ken_text_delta', data: { text: 'it.' } },
      { type: 'ken_run_end', data: {} },
    ])
    expect(s.items).toEqual([{ kind: 'ken', id: 1, text: 'Ship it.' }])
  })
})

describe('history', () => {
  test('rebuilds every persisted row kind', () => {
    const entries: HistoryEntry[] = [
      { role: 'user', text: 'Make it fast', at: 1 },
      { role: 'assistant', text: 'On it.', at: 2 },
      { role: 'assistant', text: '   ' },
      { role: 'user', text: '/commit', command: true },
      { role: 'user', text: 'review it', hook: 'ideal' },
      { role: 'assistant', text: '', plan: { reason: 'big change' } },
      { role: 'assistant', text: '', compacted: true, compactionCounts: { originalCount: 9, newCount: 2 } },
      { role: 'assistant', text: '', error: { headline: 'Network down', scope: 'error' } },
      { role: 'assistant', text: '', stopped: { source: 'esc' } },
      { role: 'assistant', text: '', prCard: { owner: 'o', repo: 'r', number: 1, url: 'u', after: 'changes' } },
      { role: 'assistant', text: '', subagentGroup: [{ agentName: 'scout', status: 'done', toolUseCount: 4 }] },
      { role: 'assistant', text: 'Ken says hi', ken: true },
      { role: 'assistant', text: '', shell: { runId: 'r', command: 'ls', exitCode: 0, durationMs: 3, cancelled: false, output: 'x' } },
    ]
    const items = itemsFromHistory(entries)
    expect(items.map((i) => i.kind)).toEqual(['user', 'assistant', 'user', 'hook', 'plan', 'compaction', 'error', 'info', 'pr_card', 'subagent_group', 'ken', 'shell'])
    expect(items[2]).toMatchObject({ command: true })
    expect(items[7]).toMatchObject({ text: 'You stopped this run with Esc.' })
    expect(items[8]).toMatchObject({ after: 'changes', pr: { url: 'u' } })
  })
})
