import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'
import * as phone from './ask-flow'
import type { AskQuestion, AskUserPrompt } from './types'

const choice: AskQuestion = { id: 'a', question: 'Which?', kind: 'choice', options: [{ label: 'One' }, { label: 'Two', value: '2' }] }
const multi: AskQuestion = { ...choice, id: 'm', kind: 'multi' }
const text: AskQuestion = { id: 't', question: 'Name?', kind: 'text' }
const closed: AskQuestion = { ...choice, id: 'c', allowOther: false }
const prompt: AskUserPrompt = { id: 'p', questions: [choice, multi, text] }

describe('ask flow', () => {
  test('typed text wins, then picks', () => {
    expect(phone.pageAnswer(choice, ['One'], '  mine ')).toBe('mine')
    expect(phone.pageAnswer(multi, ['One', '2'], '')).toEqual(['One', '2'])
    expect(phone.pageAnswer(closed, [], 'typed')).toBeNull()
  })

  test('Next pages forward, Submit sends every answer', () => {
    let flow: phone.AskFlow = { ...phone.freshAskFlow('p'), picks: { a: ['2'] } }
    const first = phone.advanceAsk(prompt, flow, '')
    expect(first.kind).toBe('page')
    if (first.kind !== 'page') return
    flow = { ...first.flow, picks: { ...first.flow.picks, m: ['One'] } }
    const second = phone.advanceAsk(prompt, flow, '')
    if (second.kind !== 'page') throw new Error('expected a page')
    expect(phone.advanceAsk(prompt, second.flow, 'Ada')).toEqual({ kind: 'send', answers: { a: '2', m: ['One'], t: 'Ada' } })
  })

  test('Back keeps what was typed', () => {
    const flow = { ...phone.freshAskFlow('p'), page: 2, texts: { m: 'x' } }
    expect(phone.backAsk(prompt, flow, 'half')).toEqual({ flow: { ...flow, page: 1, texts: { m: 'x', t: 'half' } }, input: 'x' })
  })

  test('the first open question, and the answered words', () => {
    const items = [
      { kind: 'ask', id: 1, sent: true },
      { kind: 'ask', id: 2, cancelled: true },
      { kind: 'ask', id: 3 },
    ]
    expect(phone.firstOpenAskId(items)).toBe(3)
    expect(phone.answeredText(prompt, { a: '2', m: ['One', '2'] }, 'ken')).toBe('Ken: 2 · One, 2')
  })
})

// The same answers as the desktop's own file, when that checkout sits next to this one.
const desktop = join(homedir(), 'gg-projects/gg-framework-media/gg-app/src/ask-flow.ts')
describe.skipIf(!existsSync(desktop))('parity with the desktop', () => {
  test('every function answers the same', async () => {
    const d = (await import(desktop)) as typeof phone
    const questions = [choice, multi, text, closed]
    for (const q of questions) {
      for (const picks of [[], ['One'], ['One', '2']]) {
        for (const typed of ['', '  ', 'mine']) {
          expect(phone.pageAnswer(q, picks, typed)).toEqual(d.pageAnswer(q, picks, typed))
          expect(phone.togglePick(q, picks, '2')).toEqual(d.togglePick(q, picks, '2'))
        }
      }
      expect(phone.askPlaceholder(q, true)).toBe(d.askPlaceholder(q, true))
      expect(phone.askPlaceholder(q, false)).toBe(d.askPlaceholder(q, false))
    }
    const prompts: AskUserPrompt[] = [prompt, { id: 'q', questions: [closed] }, { id: 'r', questions: [text, choice] }]
    for (const p of prompts) {
      for (let page = 0; page < p.questions.length + 1; page++) {
        for (const picks of [{}, { a: ['One'] }, { a: ['2'], m: ['One'], c: ['One'] }] as Record<string, string[]>[]) {
          for (const input of ['', 'typed']) {
            const flow = { promptId: p.id, page, picks, texts: { t: 'kept' } }
            expect(phone.advanceAsk(p, flow, input)).toEqual(d.advanceAsk(p, flow, input))
            expect(phone.backAsk(p, flow, input)).toEqual(d.backAsk(p, flow, input))
          }
        }
      }
    }
  })
})
