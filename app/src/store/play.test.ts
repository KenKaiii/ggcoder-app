import { describe, expect, test } from 'bun:test'
import { channel } from '../test-support/play-fixtures'
import type { PlayCoderState, PlayState } from '../wire/protocol'
import { allWatch, APPROVALS, coderCritter, filterChannels, coderPreview, coderUnread, leadPreview, leadUnread, needsYou, ownRequest, playThreadOf, quickAnswers, requestsFor, trayRequests, validChannelName, withApprovals } from './play'

const coder = (over: Partial<PlayCoderState> = {}): PlayCoderState => ({ project: '/p/app', sessionPath: '/s/c1.jsonl', title: 'Fix login', status: 'working', queued: 0, ...over })

describe('Play helpers', () => {
  test("counts a coder's question on its row, and one with no live row on the captain's", () => {
    const k = coder()
    const c = channel({ coders: [k] })
    const requests = [
      { sessionId: 'a', channelId: 'web', project: '/p/app', sessionPath: '/s/c1.jsonl', askId: '1', questions: [] },
      { sessionId: 'b', channelId: 'web', project: '/p/site', sessionPath: '/s/c2.jsonl', askId: '2', questions: [] },
      { sessionId: 'c', channelId: 'web', project: null, sessionPath: '/s/lead.jsonl', askId: '3', questions: [] },
      { sessionId: 'd', channelId: 'other', project: null, sessionPath: null, askId: '4', questions: [] },
    ]
    expect(coderUnread(c, k, requests)).toBe(1)
    expect(leadUnread(c, requests)).toBe(2)
  })

  test('row lines say what a captain and a coder are doing', () => {
    expect(leadPreview(channel(), true)).toEqual({ text: 'Needs you', mark: 'ask' })
    expect(leadPreview(channel({ folders: [] }), false)).toEqual({ text: 'Add projects to start' })
    expect(leadPreview(channel({ reading: ['/p/app'] }), false)).toEqual({ text: 'Reading projects…', mark: 'run' })
    expect(leadPreview(channel({ status: 'working' }), false)).toEqual({ text: 'Thinking', mark: 'run' })
    expect(leadPreview(channel({ status: 'asking', coders: [coder(), coder({ project: '/p/b' }), coder({ status: 'asking' })] }), false)).toEqual({ text: 'Leading 2 coders', mark: 'run' })
    expect(coderPreview(coder({ status: 'queued' }))).toEqual({ text: 'Waiting: Fix login' })
    expect(coderPreview(coder({ queued: 2 }))).toEqual({ text: 'Fix login · 2 waiting', mark: 'run' })
  })

  test('finds which thread a session is', () => {
    const k = coder()
    const state: PlayState = { channels: [channel({ coders: [k] })], requests: [] }
    expect(playThreadOf(state, '/h/.gg/play/channels/web/', null)?.kind).toBe('channel')
    expect(playThreadOf(state, '/p/app', '/s/c1.jsonl')).toMatchObject({ kind: 'coder', project: '/p/app', coder: k })
    expect(playThreadOf(state, '/p/app', '/s/old.jsonl', { channelId: 'web', project: '/p/app' })).toMatchObject({ kind: 'coder', coder: null })
    expect(playThreadOf(state, '/p/other', '/s/x.jsonl')).toBeNull()
  })

  test('lists open requests with who asked', () => {
    const state: PlayState = {
      channels: [channel()],
      requests: [
        { sessionId: 'a', channelId: 'web', project: '/p/app', sessionPath: null, askId: '1', questions: [] },
        { sessionId: 'c', channelId: 'web', project: null, sessionPath: null, askId: '3', questions: [] },
      ],
    }
    expect(needsYou(state).map((n) => n.from)).toEqual(['app', 'Pip'])
  })

  test('watchers across projects, and channel names', () => {
    expect(allWatch(channel({ projectWatch: { '/p/app': { ci: false, pr: true } } }))).toEqual({ ci: 'mixed', pr: true })
    expect(validChannelName('web-2')).toBe(true)
    expect(validChannelName('web--2')).toBe(false)
    expect(validChannelName('elevenchars')).toBe(false)
  })

  test("a coder's face is fixed by its project", () => {
    expect(coderCritter('/p/app')).toEqual(coderCritter('/p/app'))
    expect(coderCritter('/p/app').tint).not.toBe('grey')
  })

  test("picks a place's to-dos: a captain its channel's, a coder its own session's", () => {
    const requests = [
      { sessionId: 'a', channelId: 'web', project: '/p/app', sessionPath: '/s/c1.jsonl', askId: '1', questions: [] },
      { sessionId: 'b', channelId: 'web', project: null, sessionPath: '/s/lead.jsonl', askId: '2', questions: [] },
      { sessionId: 'c', channelId: 'ops', project: null, sessionPath: null, askId: '3', questions: [] },
    ]
    const coderPlace = { channelId: 'web', project: '/p/app', sessionPath: '/s/c1.jsonl' }
    expect(requestsFor(requests, { channelId: 'web', project: null })).toHaveLength(2)
    expect(requestsFor(requests, coderPlace)).toEqual([requests[0]!])
    expect(requestsFor(requests, { ...coderPlace, sessionPath: '/s/old.jsonl' })).toEqual([])
    expect(requestsFor(requests, { channelId: 'web', project: '/p/other' })).toEqual([])
    expect(requestsFor(requests, null)).toEqual([])
  })

  test("offers a short choice's options as buttons, the recommended one last", () => {
    expect(quickAnswers({ id: 'q', question: 'Push?', kind: 'confirm' })?.map((q) => q.label)).toEqual(['Reject', 'Approve'])
    expect(
      quickAnswers({ id: 'q', question: 'Which?', kind: 'choice', options: [{ label: 'A', recommended: true }, { label: 'B', value: 'b' }] }),
    ).toEqual([
      { label: 'B', value: 'b', primary: false },
      { label: 'A', value: 'A', primary: true },
    ])
    expect(quickAnswers({ id: 'q', question: 'Which?', kind: 'choice', options: [{ label: '1' }, { label: '2' }, { label: '3' }, { label: '4' }] })).toBeNull()
    expect(quickAnswers({ id: 'q', question: 'x', kind: 'text' })).toBeNull()
    // A coder's risky step: Reject, This job, Allow once (recommended, where Approve sits).
    expect(
      quickAnswers({
        id: 'approve',
        question: 'Allow the app coder: git push?',
        kind: 'choice',
        options: [{ label: 'Reject', value: 'reject' }, { label: 'This job', value: 'job', hint: 'Allow pushes until this job ends' }, { label: 'Allow once', value: 'once', recommended: true }],
      }),
    ).toEqual([
      { label: 'Reject', value: 'reject', primary: false },
      { label: 'This job', value: 'job', primary: false },
      { label: 'Allow once', value: 'once', primary: true },
    ])
  })

  test('an approval change allows a kind for good or makes it ask again, in the list order', () => {
    expect(APPROVALS.map((a) => a.kind)).toEqual(['push', 'merge', 'branch-delete', 'install', 'deps', 'env'])
    expect(withApprovals(['install'], { push: true })).toEqual(['push', 'install'])
    expect(withApprovals(['push', 'install'], { install: false })).toEqual(['push'])
    expect(withApprovals(['push'], { push: true, env: false })).toEqual(['push'])
  })
})

test("the thread's own questions go to its question card, not the tray", () => {
  const place = { channelId: 'web', project: null }
  const q = { id: 'a', question: 'Which?', kind: 'text' as const }
  const requests = [
    { sessionId: 'lead', channelId: 'web', project: null, sessionPath: null, askId: 'q1', questions: [q] },
    { sessionId: 'lead', channelId: 'web', project: null, sessionPath: null, askId: 'q2', questions: [q] },
    { sessionId: 'coder', channelId: 'web', project: '/p/app', sessionPath: null, askId: 'q1', questions: [q] },
  ]
  expect(trayRequests(requests, place, 'lead').map((r) => `${r.sessionId}:${r.askId}`)).toEqual(['coder:q1'])
  expect(trayRequests(requests, place, null)).toHaveLength(3)
  // The card asks the first one the transcript doesn't already hold (open, answered or skipped there).
  expect(ownRequest(requests, 'lead', [])?.askId).toBe('q1')
  expect(ownRequest(requests, 'lead', ['q1'])?.askId).toBe('q2')
  expect(ownRequest(requests, 'lead', ['q1', 'q2'])).toBe(null)
  expect(ownRequest(requests, null, [])).toBe(null)
})

test('search keeps a matching channel whole, and otherwise only its matching coders', () => {
  const web = channel({ id: 'web', name: 'launch', lead: { name: 'Kapitan', critter: coderCritter('y') }, coders: [coder({ project: '/p/shop-app' }), coder({ project: '/p/shop-site' })] })
  const docs = channel({ id: 'docs', name: 'docs', lead: { name: 'Pip', critter: coderCritter('x') }, coders: [] })
  const ids = (q: string) => filterChannels([web, docs], q).map((m) => `${m.channel.id}:${m.showLead ? 'lead' : '-'}:${m.coders.map((k) => k.project).join(',')}`)
  expect(ids('')).toEqual(['web:lead:/p/shop-app,/p/shop-site', 'docs:lead:'])
  expect(ids('  PIP ')).toEqual(['docs:lead:'])
  expect(ids('team lead')).toEqual(['web:lead:/p/shop-app,/p/shop-site', 'docs:lead:'])
  expect(ids('site')).toEqual(['web:-:/p/shop-site'])
  expect(ids('coder')).toEqual(['web:-:/p/shop-app,/p/shop-site'])
  expect(ids('nothing')).toEqual([])
})

test('a coder never wears its captain\'s colour family', () => {
  const kin: Record<string, string[]> = { sky: ['sky', 'steel', 'peri'], sage: ['sage', 'mint'], butter: ['butter', 'sand'], rose: ['rose'] }
  for (const [captain, family] of Object.entries(kin))
    for (const p of ['/p/app', '/p/site', '/p/api', '/p/docs', '/p/web', '/p/cli', '/p/a', '/p/b', '/p/c', '/p/d']) {
      const look = coderCritter(p, captain as 'sky')
      expect(family).not.toContain(look.tint)
      // Only the colour changes.
      expect({ ...look, tint: 'x' }).toEqual({ ...coderCritter(p), tint: 'x' })
    }
  // Outside the family, it keeps its own colour.
  const own = coderCritter('/p/app').tint
  const other = (['rose', 'lilac', 'olive'] as const).find((t) => t !== own)!
  expect(coderCritter('/p/app', other).tint).toBe(own)
})

test('the tray leaves out a question this thread answered, while the computer still lists it', () => {
  const place = { channelId: 'web', project: null }
  const requests = [{ sessionId: 'lead', channelId: 'web', project: null, sessionPath: null, askId: 'q1', questions: [{ id: 'a', question: 'Which?', kind: 'text' as const }] }]
  expect(trayRequests(requests, place, 'lead')).toEqual([])
  expect(ownRequest(requests, 'lead', ['q1'])).toBe(null)
})
