import { describe, expect, test } from 'bun:test'
import { askFieldPlaceholder, askPanelHeight, modelLabel, trigger } from './composer-logic'

describe('composer', () => {
  test('finds the token being typed', () => {
    expect(trigger('look at @src/Ap')).toEqual({ kind: '@', query: 'src/Ap', start: 8 })
    expect(trigger('@')).toEqual({ kind: '@', query: '', start: 0 })
    expect(trigger('email me@x.dev')).toBeNull()
    expect(trigger('/comm')).toEqual({ kind: '/', query: 'comm', start: 0 })
    expect(trigger('/commit now')).toBeNull()
    // `!` commands stay on the desktop: a `!` line is a plain message.
    expect(trigger('!pnpm te')).toBeNull()
    expect(trigger('plain words')).toBeNull()
  })

  test('names models briefly', () => {
    expect(modelLabel('claude-opus-4-6')).toBe('Opus 4.6')
    expect(modelLabel('anthropic/claude-sonnet-4-5-20250929')).toBe('Sonnet 4.5')
    expect(modelLabel('gpt-5.5')).toBe('gpt-5.5')
    expect(modelLabel(undefined)).toBe('Model')
    expect(modelLabel('a-very-long-local-model-name:q4')).toBe('a-very-long-local-mod…')
  })
})

describe('the open question card', () => {
  test('takes 45% of the screen with the keyboard down', () => {
    expect(askPanelHeight(874, 0, 114)).toBe(393)
  })

  test('with the keyboard up, fits between the header and the field', () => {
    // 874pt screen, a 336pt keyboard, 62pt status bar + 52pt header: what's left above Next and the field.
    expect(askPanelHeight(874, 336, 114)).toBe(874 - 336 - 114 - 185)
  })

  test('never shrinks past a fifth of the screen', () => {
    expect(askPanelHeight(600, 400, 114)).toBe(120)
  })
})

test('with a question open the field keeps one line: its placeholder is short', () => {
  const choice = { id: 'a', question: 'Which?', kind: 'choice' as const, options: [{ label: 'A' }] }
  expect(askFieldPlaceholder(choice)).toBe('Or type your own answer')
  expect(askFieldPlaceholder({ ...choice, allowOther: false })).toBe('Pick an option above')
  expect(askFieldPlaceholder({ id: 't', question: 'Name?', kind: 'text' })).toBe('Type your answer')
  for (const q of [choice, { ...choice, allowOther: false }]) expect(askFieldPlaceholder(q).length).toBeLessThan(32)
})
