import { describe, expect, test } from 'bun:test'
import ask from './fixtures/ask-and-plan.json'
import hooks from './fixtures/hooks.json'
import lifecycle from './fixtures/lifecycle.json'
import simple from './fixtures/simple-reply.json'
import tools from './fixtures/tools-and-subagents.json'
import { itemsFromHistory, type HistoryEntry } from './history'
import { addShellRow, addUserMessage, answerAsk, clearSending, closePlanReview, reduceSession, type SessionEvent } from './session'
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

    const s = play(simple)
    expect(kinds(s)).toEqual(['assistant'])
    expect(only(s, 'assistant')[0]).toEqual({ kind: 'assistant', id: 1, text: 'Hello there, Ken.', at: 1300 })
    expect(s.running).toBe(false)
    expect(s.contextTokens).toBe(3900)
    expect(s.status).toBe('Response ready in 1s · ↓ 40 tokens')
    expect(s.state?.thinkingLevel).toBe('high')
  })

  test('tools get a block; sub-agents and images get rows; a new turn starts a new bubble', () => {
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

    expect(only(during, 'tools')[0]).toMatchObject({ tools: [{ toolCallId: 't1', name: 'bash', status: 'done', result: '2 failed' }], startedAt: 1300 })
    expect(only(during, 'tools')[0]!.endedAt).toBeUndefined()

    const s = play(tools)
    expect(kinds(s)).toEqual(['assistant', 'tools', 'subagent_group', 'images', 'assistant'])
    // run_start at 1100, run_end at 2600: the run's last block carries the turn's time.
    expect(only(s, 'tools')[0]).toMatchObject({ endedAt: 2600, turnMs: 1500 })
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

describe('Play threads', () => {
  test('delivered messages and replies become labelled user bubbles; tools group between text', async () => {
    const thread = (await import('./fixtures/play-thread.json')).default as SessionEvent[]
    const s = play(thread)
    expect(kinds(s)).toEqual(['user', 'tools', 'assistant', 'tools', 'user', 'user'])
    expect(only(s, 'user').map((u) => u.play ?? null)).toEqual([
      { kind: 'reply', from: 'app', project: '/p/app', sessionPath: '/s/c1.jsonl' },
      { kind: 'message', from: 'Pip', title: 'Footer' },
      null,
    ])
    const [first, last] = only(s, 'tools')
    // ask_user has its own row: it never joins a block. A run's still-running rows end with it.
    expect(first!.tools.map((t) => [t.name, t.status])).toEqual([
      ['read', 'done'],
      ['bash', 'done'],
    ])
    expect(first!.turnMs).toBeUndefined()
    expect(last!.tools.map((t) => t.name)).toEqual(['edit'])
    expect(last).toMatchObject({ endedAt: 1900, turnMs: 700 })
  })

  test('history reads tool blocks and Play labels', () => {
    const items = itemsFromHistory([
      { role: 'user', text: 'Fix it', play: { kind: 'message', from: 'Pip', title: 'Fix' } },
      { role: 'assistant', text: '', tools: { calls: [{ id: 'a', name: 'bash', args: { command: 'ls' }, isError: false, at: 5 }, { id: 'b', name: 'read', args: {}, isError: true, at: 9 }], turnMs: 4000 } },
      { role: 'assistant', text: 'Done.' },
    ] as HistoryEntry[])
    expect(items.map((i) => i.kind)).toEqual(['user', 'tools', 'assistant'])
    expect(items[0]).toMatchObject({ play: { kind: 'message', from: 'Pip', title: 'Fix' } })
    expect(items[1]).toMatchObject({ kind: 'tools', startedAt: 5, endedAt: 9, turnMs: 4000, tools: [{ toolCallId: 'a', status: 'done', isError: false }, { toolCallId: 'b', isError: true }] })
  })
})

describe('tool summaries', () => {
  test('sum up a block the way the desktop does', async () => {
    const { summarizeTools, workedFor, toolTarget, toolVerb } = await import('./tool-summary')
    const rows = [
      { name: 'bash', args: { command: 'pnpm test\nmore' }, status: 'done' as const },
      { name: 'read', args: { file_path: '/a' }, status: 'done' as const },
      { name: 'read', args: { file_path: '/a' }, status: 'done' as const },
      { name: 'edit', args: { files: [{ file_path: '/a' }, { file_path: '/b' }] }, status: 'done' as const, isError: true },
    ]
    expect(summarizeTools(rows)).toBe('Ran 1 command · read 1 file · edited 2 files · 1 failed')
    expect(workedFor(125_000, rows.slice(0, 1))).toBe('Worked for 2m 5s · ran 1 command')
    expect(toolTarget('bash', rows[0]!.args)).toBe('pnpm test')
    expect(toolTarget('edit', rows[3]!.args)).toBe('2 files')
    expect(toolVerb('browser')).toBe('Used browser')
  })
})

describe('proofs and recordings (desktop proof-items.ts)', () => {
  const proof = (stage: string, steps: { title: string; status: string }[]) => ({
    id: 'p1',
    title: 'Sign-in works',
    stage,
    target: 'web',
    createdAt: '2026-12-09T00:00:00Z',
    updatedAt: '2026-12-09T00:00:00Z',
    cwd: '/p',
    steps,
  })
  const end = (id: string, details: unknown): SessionEvent => ({ type: 'tool_call_end', data: { toolCallId: id, isError: false, result: 'ok', details } })

  test("a recording gets its own row; a Proof keeps one card that moves from plan to verdict", () => {
    const s = play([
      { type: 'run_start', data: {} },
      { type: 'text_delta', data: { text: 'Checking.' } },
      { type: 'tool_call_start', data: { toolCallId: 'b1', name: 'browser', args: {} } },
      end('b1', { videos: [{ path: '/p/.gg/browser/r.mp4', mediaType: 'video/mp4', poster: '/p/.gg/browser/r.jpg', durationMs: 12000, width: 1280, height: 720 }, { path: 7 }] }),
      { type: 'tool_call_start', data: { toolCallId: 'p1a', name: 'proof', args: {} } },
      end('p1a', { proof: proof('plan', [{ title: 'Open the page', status: 'pending' }]) }),
      { type: 'tool_call_start', data: { toolCallId: 'p1b', name: 'proof', args: {} } },
      end('p1b', { proof: proof('pass', [{ title: 'Open the page', status: 'pass' }]) }),
    ])
    expect(only(s, 'videos')[0]?.videos).toEqual([{ kind: 'video', path: '/p/.gg/browser/r.mp4', mediaType: 'video/mp4', poster: '/p/.gg/browser/r.jpg', durationMs: 12000, width: 1280, height: 720 }])
    const cards = only(s, 'proof')
    expect(cards).toHaveLength(1)
    expect(cards[0]!.proof).toMatchObject({ stage: 'pass', evidence: [], plan: [] })
    expect(kinds(s).indexOf('proof')).toBeLessThan(kinds(s).lastIndexOf('tools'))
    expect(only(s, 'assistant')[0]?.live).toBeUndefined()
  })

  test('history restores recordings, and each Proof once, in its first place with its latest state', () => {
    const items = itemsFromHistory([
      { role: 'assistant', text: '', proof: proof('running', []) as never },
      { role: 'assistant', text: '', toolVideos: [{ kind: 'video', path: '/p/.gg/device/a.mp4', mediaType: 'video/mp4' }] },
      { role: 'assistant', text: '', proof: proof('fail', [{ title: 'Tap send', status: 'fail' }]) as never },
    ])
    expect(items.map((i) => i.kind)).toEqual(['proof', 'videos'])
    expect(items[0]).toMatchObject({ kind: 'proof', proof: { stage: 'fail' } })
  })

  test("a call still going when the history loaded keeps its block open until it ends", () => {
    const items = itemsFromHistory([{ role: 'assistant', text: '', tools: { calls: [{ id: 'c1', name: 'bash', args: {}, isError: false, running: true }] } }])
    const block = items[0] as Extract<Item, { kind: 'tools' }>
    expect(block.endedAt).toBeUndefined()
    expect(block.tools[0]?.status).toBe('running')
  })
})

describe('joining mid-run (desktop fillReplyGap)', () => {
  const ready = (extra: Record<string, unknown>): SessionEvent => ({ type: 'ready', data: { running: true, ...extra } })

  test('a reply already under way shows from its start', () => {
    const s = play([ready({ streamingReply: 'Hello the' }), { type: 'text_delta', data: { text: 're', offset: 9 } }, { type: 'text_delta', data: { text: '!', offset: 11 } }])
    expect(only(s, 'assistant').map((a) => a.text)).toEqual(['Hello there!'])
  })

  test('a reconnect fills only the part this phone missed', () => {
    const s = play([
      { type: 'run_start', data: {} },
      { type: 'text_delta', data: { text: 'One ', offset: 0 } },
      ready({ streamingReply: 'One two ' }),
      { type: 'text_delta', data: { text: 'three', offset: 8 } },
    ])
    expect(only(s, 'assistant').map((a) => a.text)).toEqual(['One two three'])
  })

  test("a snapshot of another reply is never spliced in", () => {
    const s = play([ready({ streamingReply: 'Old reply text' }), { type: 'text_delta', data: { text: 'New', offset: 0 } }, { type: 'text_delta', data: { text: ' one', offset: 3 } }])
    expect(only(s, 'assistant').map((a) => a.text)).toEqual(['New one'])
  })

  test('a draft armed before joining stays held, and a compaction under way shows', () => {
    const s = play([ready({ armedHooks: ['ideal', 'other'], compacting: true }), { type: 'text_delta', data: { text: 'draft', offset: 0 } }])
    expect(s.run.armed).toEqual(['ideal'])
    expect(only(s, 'assistant')).toHaveLength(0)
    expect(only(s, 'compaction')[0]?.status).toBe('running')
    const after = reduceSession(s, ready({ compacting: false }), 5000)
    expect(only(after, 'compaction')[0]?.status).toBe('done')
  })
})

describe('working states', () => {
  const ev = (v: ReturnType<typeof emptySession>, type: string, data: Record<string, unknown> = {}, now = 1000) => reduceSession(v, { type, data }, now)
  test('a send while idle says Sending until the run starts', () => {
    let v = addUserMessage(emptySession('s'), { text: 'hi' }, 500)
    expect(v.sendingAt).toBe(500)
    expect(clearSending(v, 400).sendingAt).toBe(500)
    expect(clearSending(v, 500).sendingAt).toBeNull()
    v = ev(v, 'run_start')
    expect(v.sendingAt).toBeNull()
    expect(addUserMessage(v, { text: 'queued' }, 600).sendingAt).toBeNull()
  })
  test('retrying clears on progress; an unfinished reply is interrupted until the run ends', () => {
    let v = ev(emptySession('s'), 'run_start')
    v = ev(v, 'retry')
    expect(v.workState).toBe('retrying')
    expect(ev(v, 'retry', { silent: true }).workState).toBe('retrying')
    v = ev(v, 'text_delta', { text: 'a' })
    expect(v.workState).toBe('working')
    expect(ev(v, 'retry', { silent: true }).workState).toBe('working')
    v = ev(v, 'truncated', { continued: false })
    expect(v.workState).toBe('interrupted')
    v = ev(v, 'run_end')
    expect(v.workState).toBe('working')
  })
})

describe('notice rows', () => {
  const ev = (v: ReturnType<typeof emptySession>, type: string, data: Record<string, unknown> = {}) => reduceSession(v, { type, data }, 1000)
  test('the same safety block again folds into ×N', () => {
    let v = ev(emptySession('s'), 'security_block', { rule: 'typosquat', target: 'reqeusts' })
    v = ev(v, 'security_block', { rule: 'typosquat', target: 'reqeusts' })
    v = ev(v, 'security_block', { rule: 'typosquat', target: 'other' })
    expect(v.items.map((i) => (i.kind === 'security' ? [i.target, i.count ?? 1] : null))).toEqual([['reqeusts', 2], ['other', 1]])
  })
  test('a verification hook keeps why it fired', () => {
    const v = ev(emptySession('s'), 'hook', { kind: 'verification', verificationReason: 'recheck' })
    expect(v.items[0]).toMatchObject({ kind: 'hook', hook: 'verification', verificationReason: 'recheck' })
  })
})

test('restored safety blocks fold too', () => {
  const sec = { rule: 'typosquat', target: 'x' } as const
  const items = itemsFromHistory([{ role: 'system', security: sec }, { role: 'system', security: sec }] as unknown as HistoryEntry[])
  expect(items.filter((i) => i.kind === 'security').map((i) => (i.kind === 'security' ? i.count : 0))).toEqual([2])
})
