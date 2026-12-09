import { describe, expect, test } from 'bun:test'
import { contentKey, forgetChoices, rememberChoice, rememberedChoice } from './remembered'

describe('remembered toggles', () => {
  test('content keys tell content apart by kind, length and hash', () => {
    expect(contentKey('code', 'abc')).toBe(contentKey('code', 'abc'))
    expect(contentKey('code', 'abc')).not.toBe(contentKey('code', 'abd'))
    expect(contentKey('code', 'abc')).not.toBe(contentKey('markdown', 'abc'))
  })

  test('a choice is kept until forgotten', () => {
    forgetChoices()
    expect(rememberedChoice('tools:c1')).toBeUndefined()
    rememberChoice('tools:c1', true)
    expect(rememberedChoice('tools:c1')).toBe(true)
    forgetChoices()
    expect(rememberedChoice('tools:c1')).toBeUndefined()
  })
})
