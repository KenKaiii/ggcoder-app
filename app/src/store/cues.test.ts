import { describe, expect, test } from 'bun:test'
import type { PhoneLiveSession, PlayRequest } from '../wire/protocol'
import { createCues } from './cues'

const s = (status: PhoneLiveSession['status'], sessionId = 's1'): PhoneLiveSession => ({
  sessionId,
  sessionPath: `/s/${sessionId}.jsonl`,
  cwd: '/p',
  mode: 'code',
  chatAgent: 'general',
  title: null,
  status,
  window: false,
  phone: true,
})

const req = (askId: string, sessionId: string): PlayRequest => ({ sessionId, channelId: 'c', project: null, sessionPath: null, askId, questions: [] })

describe('in-app sound cues', () => {
  test('every run finishing and a new question sound; first sight stays quiet', () => {
    let t = 0
    const cues = createCues({ now: () => t })
    expect(cues.live([s('ask')])).toBeNull()
    expect(cues.live([s('run')])).toBeNull()
    t = 2000
    expect(cues.live([s('idle')])).toBe('done')
    cues.live([s('run')])
    t += 15_000
    expect(cues.live([s('idle')])).toBe('done')
    t += 60_000
    expect(cues.live([s('ask')])).toBe('ask')
  })

  test('a minimum run length keeps shorter runs quiet', () => {
    let t = 0
    const cues = createCues({ now: () => t, minRunMs: 10_000 })
    cues.live([s('run')])
    t = 9000
    expect(cues.live([s('idle')])).toBeNull()
    cues.live([s('run')])
    t += 10_000
    expect(cues.live([s('idle')])).toBe('done')
  })

  test('a question beats a finish in the same update', () => {
    let t = 0
    const cues = createCues({ now: () => t })
    cues.live([s('run', 'a'), s('idle', 'b')])
    t = 20_000
    expect(cues.live([s('idle', 'a'), s('ask', 'b')])).toBe('ask')
  })

  test("Play: only requests that weren't open before, once per session", () => {
    let t = 0
    const cues = createCues({ now: () => t })
    expect(cues.play({ channels: [], requests: [req('a', 'x')] })).toBeNull()
    expect(cues.play({ channels: [], requests: [req('a', 'x'), req('b', 'y')] })).toBe('ask')
    expect(cues.play({ channels: [], requests: [req('a', 'x'), req('b', 'y')] })).toBeNull()
    expect(cues.play({ channels: [], requests: [req('c', 'y')] })).toBeNull()
    t += 31_000
    expect(cues.play({ channels: [], requests: [req('d', 'y')] })).toBe('ask')
  })
})
