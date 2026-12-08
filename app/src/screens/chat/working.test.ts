import { describe, expect, test } from 'bun:test'
import { elapsed, WORD_MS, WORKING_WORDS, workingWord } from './working'

describe('working line', () => {
  test('the word is fixed by the turn start and moves on every few seconds', () => {
    const start = 3_000
    expect(workingWord(start, start)).toBe(WORKING_WORDS[3])
    expect(workingWord(start, start + WORD_MS - 1)).toBe(WORKING_WORDS[3])
    expect(workingWord(start, start + WORD_MS)).toBe(WORKING_WORDS[4])
    expect(workingWord(null, 0)).toBe(WORKING_WORDS[0])
    expect(workingWord(19_000, 19_000 + WORD_MS)).toBe(WORKING_WORDS[0])
  })

  test('elapsed reads like the desktop', () => {
    expect(elapsed(12_400)).toBe('12s')
    expect(elapsed(120_000)).toBe('2m')
    expect(elapsed(125_000)).toBe('2m 5s')
  })
})
