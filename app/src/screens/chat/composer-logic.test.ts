import { describe, expect, test } from 'bun:test'
import { modelLabel, trigger } from './composer-logic'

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
