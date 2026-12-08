import { describe, expect, test } from 'bun:test'
import { channel } from '../test-support/play-fixtures'
import type { PlayCoderState, PlayState } from '../wire/protocol'
import { allWatch, coderCritter, coderPreview, coderUnread, leadPreview, leadUnread, needsYou, playThreadOf, quickAnswers, requestsFor, validChannelName } from './play'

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
    expect(leadPreview(channel(), true)).toBe('Needs you')
    expect(leadPreview(channel({ folders: [] }), false)).toBe('Add projects to start')
    expect(leadPreview(channel({ reading: ['/p/app'] }), false)).toBe('Reading projects…')
    expect(leadPreview(channel({ status: 'working' }), false)).toBe('Working…')
    expect(coderPreview(coder({ status: 'queued' }))).toBe('Waiting: Fix login')
    expect(coderPreview(coder({ queued: 2 }))).toBe('Fix login · 2 waiting')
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
  })
})
