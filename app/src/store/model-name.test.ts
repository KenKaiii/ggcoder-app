import { expect, test } from 'bun:test'
import { droppedBrand, modelDisplayName, modelShortName, shortModelName, thinkingLabel } from './model-name'

test('short names drop a leading Claude before a family word', () => {
  expect(shortModelName('Claude Opus 5.5')).toBe('Opus 5.5')
  expect(shortModelName('Grok 4.7')).toBe('Grok 4.7')
  expect(shortModelName('Claude 3')).toBe('Claude 3')
  expect(droppedBrand('Claude Sonnet 5')).toBe('Claude')
  expect(modelDisplayName([{ id: 'x', name: 'X Model' }], 'x')).toBe('X Model')
  expect(modelDisplayName(null, 'raw-id')).toBe('raw-id')
  expect(modelDisplayName([], undefined)).toBe('…')
  expect(modelShortName([{ id: 'o', name: 'Claude Opus 5.5' }], 'o')).toBe('Opus 5.5')
})

test('thinking labels', () => {
  expect(thinkingLabel('high')).toBe('High')
  expect(thinkingLabel('xhigh')).toBe('X-High')
  expect(thinkingLabel(null)).toBe('Off')
  expect(thinkingLabel('turbo')).toBe('Turbo')
})
