import { expect, test } from 'bun:test'
import { groupByProvider, providerLabel } from './provider-labels'

test('groups follow the desktop order, local last, one per endpoint', () => {
  const groups = groupByProvider([
    { id: 'l1', provider: 'local', endpoint: 'Ollama' },
    { id: 'g', provider: 'gemini' },
    { id: 'zz', provider: 'zeta' },
    { id: 'a', provider: 'anthropic' },
    { id: 'a2', provider: 'anthropic' },
  ])
  expect(groups.map((g) => g.label)).toEqual(['Anthropic', 'Gemini', 'zeta', 'Local · Ollama'])
  expect(groups[0]!.models.map((m) => m.id)).toEqual(['a', 'a2'])
  expect(providerLabel('xai')).toBe('xAI (Grok)')
})
