import { describe, expect, test } from 'bun:test'
import { CHAT_PHRASES, HERO_PHRASES } from '../../ascii/hero'
import { emptyHint, emptyPhrases, showsEmpty, spokenPhrase } from './empty-state'

const thread = (over: Partial<{ error: string | null; items: unknown[]; running: boolean; kenRunning: boolean }> = {}) => ({
  error: over.error ?? null,
  view: { items: over.items ?? [], running: over.running ?? false, kenRunning: over.kenRunning ?? false },
})

describe('empty thread', () => {
  test('shows only once a thread with nothing in it has settled', () => {
    expect(showsEmpty(true, thread())).toBe(true)
    // Still loading: the opening face shows, never the empty page.
    expect(showsEmpty(false, thread())).toBe(false)
    expect(showsEmpty(true, undefined)).toBe(false)
  })

  test('any message, run or error hides it', () => {
    expect(showsEmpty(true, thread({ items: [{ kind: 'user' }] }))).toBe(false)
    expect(showsEmpty(true, thread({ running: true }))).toBe(false)
    expect(showsEmpty(true, thread({ kenRunning: true }))).toBe(false)
    expect(showsEmpty(true, thread({ error: 'Your computer is offline.' }))).toBe(false)
  })

  test('chats talk, code threads ship', () => {
    expect(emptyPhrases('chat')).toBe(CHAT_PHRASES)
    expect(emptyPhrases('code')).toBe(HERO_PHRASES)
  })

  test('the hint names who to tell and where', () => {
    expect(emptyHint({ mode: 'code', project: 'docs', captain: { name: 'Pip', channel: 'docs' } })).toBe("A fresh start in #docs. Tell Pip what you'd like done.")
    expect(emptyHint({ mode: 'code', project: 'app', coder: 'app' })).toBe('A fresh start in app. Say what to build below.')
    expect(emptyHint({ mode: 'code', project: 'app' })).toBe('A new session in app. Say what to build below.')
    expect(emptyHint({ mode: 'code', project: '' })).toBe('A new session. Say what to build below.')
    expect(emptyHint({ mode: 'chat', project: 'app' })).toBe('A new chat. Ask anything below.')
  })

  test('phrases read out in sentence case', () => {
    expect(spokenPhrase("LET'S SHIP SOMETHING")).toBe("Let's ship something")
  })
})
