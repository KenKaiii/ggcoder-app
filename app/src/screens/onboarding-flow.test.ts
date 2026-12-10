import { describe, expect, test } from 'bun:test'
import { cameraLine, dockFor, pairNote, stepAfterWelcome } from './onboarding-flow'

describe('onboarding flow', () => {
  test('Welcome leads to the access step unless the camera is already allowed', () => {
    expect(stepAfterWelcome('granted')).toBe('pair')
    for (const camera of ['undetermined', 'denied', 'restricted'] as const) expect(stepAfterWelcome(camera)).toBe('access')
  })

  test('the access step asks once, then points at Settings, then moves on', () => {
    expect(dockFor('access', 'idle', 'undetermined')).toBe('access:allow')
    expect(dockFor('access', 'idle', 'denied')).toBe('access:settings')
    expect(dockFor('access', 'idle', 'granted')).toBe('access:continue')
    expect(dockFor('access', 'idle', 'restricted')).toBe('access:continue')
  })

  test('the Pair step offers its keys, Cancel while pairing, and nothing once paired', () => {
    expect(dockFor('pair', 'idle', 'granted')).toBe('pair:ready')
    expect(dockFor('pair', 'failed', 'denied')).toBe('pair:ready')
    expect(dockFor('pair', 'pairing', 'granted')).toBe('pair:busy')
    expect(dockFor('pair', 'paired', 'granted')).toBe('pair:done')
  })

  test('Welcome keeps its one key whatever else is going on', () => {
    expect(dockFor('welcome', 'paired', 'undetermined')).toBe('welcome')
  })

  test('each camera state has its own line', () => {
    const lines = (['undetermined', 'granted', 'denied', 'restricted'] as const).map(cameraLine)
    expect(new Set(lines).size).toBe(4)
    expect(cameraLine('denied')).toContain('Settings')
  })

  test('the pill says how a pairing is going, and nothing while idle', () => {
    expect(pairNote({ kind: 'idle' })).toBeNull()
    expect(pairNote({ kind: 'pairing', machine: 'Studio' })).toEqual({ text: 'Pairing with Studio…', tint: 'butter', mood: 'working' })
    expect(pairNote({ kind: 'paired', machine: 'Studio' })).toEqual({ text: 'Paired with Studio', tint: 'sage', mood: 'done' })
    expect(pairNote({ kind: 'failed', message: 'This phone is no longer paired.' })).toEqual({ text: 'This phone is no longer paired.', tint: 'grey', mood: 'failed' })
  })
})
