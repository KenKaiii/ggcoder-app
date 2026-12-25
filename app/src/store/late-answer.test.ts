import { describe, expect, test } from 'bun:test'
import { lateAnswerText, parseLateAnswer } from './late-answer'

describe('late answers', () => {
  test('the phone writes what the computer sends, and reads it back as question and answer', () => {
    const text = lateAnswerText(
      [
        { id: 'a', question: 'Which plugins?' },
        { id: 'b', question: 'Which plans?' },
      ],
      { a: "Er this is not at all what I'm after.\nThe critters.", b: ['Free', 'Pro'] },
    )
    expect(text.startsWith('Late answer to: Which plugins?\n→ Er this')).toBe(true)
    expect(text.endsWith('carry on.)')).toBe(true)
    expect(parseLateAnswer(text)).toEqual([
      { question: 'Which plugins?', answer: "Er this is not at all what I'm after.\nThe critters." },
      { question: 'Which plans?', answer: 'Free, Pro' },
    ])
  })

  test('restores saved approval labels without rewriting other answers', () => {
    const question = 'Allow the omarx coder: git push?'
    for (const [value, label] of [['job', 'This job'], ['once', 'Allow once'], ['reject', 'Reject']] as const) {
      const text = lateAnswerText([{ id: 'a', question }, { id: 'b', question: 'What is the\nkey?' }], { a: value, b: 'job' })
      expect(parseLateAnswer(text)).toEqual([{ question, answer: label }, { question: 'What is the\nkey?', answer: 'job' }])
    }
  })

  test('any other message is not one', () => {
    expect(parseLateAnswer('Hello there')).toBeNull()
    expect(parseLateAnswer('Reply from gg-coder:\n\nDone.')).toBeNull()
  })
})

describe('a late answer in the chat', () => {
  test('joins as your message without starting a send', async () => {
    const { addAnswerMessage } = await import('./session')
    const { emptySession } = await import('./types')
    const v = addAnswerMessage(emptySession('s'), lateAnswerText([{ id: 'a', question: 'Which?' }], { a: 'This one' }), 5)
    const last = v.items.at(-1)
    expect(last?.kind).toBe('user')
    expect(v.sendingAt ?? null).toBeNull()
  })
})
