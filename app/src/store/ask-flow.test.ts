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
    let flow: phone.AskFlow = { ...phone.freshAskFlow(1), picks: { a: ['2'] } }
    const first = phone.advanceAsk(prompt, flow, '')
    expect(first.kind).toBe('page')
    if (first.kind !== 'page') return
    flow = { ...first.flow, picks: { ...first.flow.picks, m: ['One'] } }
    const second = phone.advanceAsk(prompt, flow, '')
    if (second.kind !== 'page') throw new Error('expected a page')
    expect(phone.advanceAsk(prompt, second.flow, 'Ada')).toEqual({ kind: 'send', answers: { a: '2', m: ['One'], t: 'Ada' } })
  })

  test('Back keeps what was typed', () => {
    const flow = { ...phone.freshAskFlow(1), page: 2, texts: { m: 'x' } }
    expect(phone.backAsk(prompt, flow, 'half')).toEqual({ flow: { ...flow, page: 1, texts: { m: 'x', t: 'half' } }, input: 'x' })
  })

  test('a new card starts over even when its prompt id was used before', () => {
    // Prompt ids restart per session: a finished 3-page "ask-1" must not leave the next "ask-1" past its only question.
    const done = { ...phone.freshAskFlow(4), page: 2, picks: { a: ['2'] } }
    expect(phone.askFlowFor(done, 9)).toEqual(phone.freshAskFlow(9))
    expect(phone.askFlowFor(done, 4)).toBe(done)
  })

  test('the first open question, and the answered words', () => {
    const items = [
      { kind: 'ask', id: 1, sent: true },
      { kind: 'ask', id: 2, cancelled: true },
      { kind: 'ask', id: 3 },
    ]
    expect(phone.firstOpenAskId(items)).toBe(3)
    expect(phone.answeredText(prompt, { a: '2', m: ['One', '2'] }, 'ken')).toBe('Ken: Two · One, Two')
    expect(phone.answeredText(prompt, { a: 'another choice', t: '2' })).toBe('another choice · 2')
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
            const flow = { askItemId: 1, page, picks, texts: { t: 'kept' } }
            expect(phone.advanceAsk(p, flow, input)).toEqual(d.advanceAsk(p, flow, input))
            expect(phone.backAsk(p, flow, input)).toEqual(d.backAsk(p, flow, input))
          }
        }
      }
    }
  })
})

test('the Needs-you sheet hands its answers and page to the question card, once', () => {
  phone.seedAsk('ask-9', { plan: 'three', extras: ['a', 'b'] }, 2, true)
  const seed = phone.takeAskSeed('ask-9')
  expect(seed).toEqual({ page: 2, picks: { plan: ['three'], extras: ['a', 'b'] }, open: true, focus: true })
  expect(phone.takeAskSeed('ask-9')).toBeUndefined()
  expect(phone.openingAskFlow('play:ask-9', seed)).toEqual({ askItemId: 'play:ask-9', page: 2, picks: { plan: ['three'], extras: ['a', 'b'] }, texts: {} })
  expect(phone.openingAskFlow(3, undefined)).toEqual(phone.freshAskFlow(3))
})

test("a question waiting as the thread opens starts minimised; one asked while you're there, or sent here to type, starts open", () => {
  expect(phone.opensMinimised('m-1', false, 200)).toBe(true)
  expect(phone.opensMinimised('m-2', false, phone.ASK_OPENING_MS + 1)).toBe(false)
  expect(phone.opensMinimised('m-3', true, 200)).toBe(false)
  // Kept as you left it.
  phone.rememberAskMinimised('m-4', false)
  expect(phone.opensMinimised('m-4', false, 200)).toBe(false)
  phone.rememberAskMinimised('m-5', true)
  expect(phone.opensMinimised('m-5', false, phone.ASK_OPENING_MS + 1)).toBe(true)
})

test('Needs you can open a card without the keyboard', () => {
  phone.seedAsk('ask-10', {}, 0, false, true)
  expect(phone.takeAskSeed('ask-10')).toEqual({ page: 0, picks: {}, open: true, focus: false })
  expect(phone.opensMinimised('ask-10', true, 100)).toBe(false)
})
