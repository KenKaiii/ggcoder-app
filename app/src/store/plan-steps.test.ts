import { expect, test } from 'bun:test'
import { hasDoneMarker, planOutcomes, segmentDoneMarkers } from './plan-steps'
import type { Item } from './types'

test('[DONE:n] markers split the text into step rows', () => {
  expect(segmentDoneMarkers('Built it. `[DONE:2]` Next up.')).toEqual([
    { kind: 'text', text: 'Built it. ' },
    { kind: 'done', stepNum: 2 },
    { kind: 'text', text: ' Next up.' },
  ])
  expect(segmentDoneMarkers('[DONE:1]\n')).toEqual([{ kind: 'done', stepNum: 1 }])
  expect(hasDoneMarker('plain')).toBe(false)
  expect(hasDoneMarker('x [done:3]')).toBe(true)
})

test('a plan row takes its latest decision', () => {
  const items: Item[] = [
    { kind: 'plan', id: 1, reason: 'r' },
    { kind: 'plan_decision', id: 2, decision: 'revise' },
    { kind: 'plan_decision', id: 3, decision: 'accepted' },
    { kind: 'plan', id: 4, reason: 'r2' },
  ]
  expect([...planOutcomes(items)]).toEqual([[1, 'accepted']])
})
