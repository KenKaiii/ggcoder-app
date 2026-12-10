import { describe, expect, test } from 'bun:test'
import { autopilotCopy, describeCompaction, describeHook, describePlanDecision, describeSecurityBlock, dotLookFor, hashKey, pickCritter, playFromCopy, summarizeCritters, CRITTER_IDS, PLAY_FROM_LINES } from './notice-copy'
import type { SubAgentLine } from './types'

describe('picking', () => {
  test('FNV-1a', () => {
    expect(hashKey('')).toBe(0x811c9dc5)
    expect(hashKey('a')).toBe(0xe40c292c)
  })
  test('a named agent keeps its critter; others vary by key and skip taken ones', () => {
    expect(pickCritter('bee', 'x', new Set())).toBe('bee')
    const first = pickCritter(undefined, 'k', new Set())
    expect(CRITTER_IDS as readonly string[]).toContain(first)
    expect(pickCritter(undefined, 'k', new Set([first]))).not.toBe(first)
  })
  test('a look is stable and never grey', () => {
    expect(dotLookFor('owl')).toEqual(dotLookFor('owl'))
    for (const id of CRITTER_IDS) expect(dotLookFor(id).tint).not.toBe('grey')
  })
})

describe('copy', () => {
  test('hooks pick by key and honour the verification reason', () => {
    expect(describeHook('ideal', 'hook-1')).toMatch(/^A critter is /)
    expect(describeHook('verification', 'hook-1', 'check_review')).toMatch(/test|check/)
    expect(describeHook('loop_break', 'hook-9')).toBe(describeHook('loop_break', 'hook-9'))
  })
  test("a Play message's lead-in varies by key, stays put, and leads into the name", () => {
    const keys = Array.from({ length: 40 }, (_, i) => `shop-app\njob ${i}`)
    for (const kind of ['message', 'reply'] as const) {
      const seen = new Set(keys.map((k) => playFromCopy(kind, k)))
      expect(seen.size).toBeGreaterThan(1)
      for (const line of seen) {
        expect(PLAY_FROM_LINES[kind] as readonly string[]).toContain(line)
        expect(line).toMatch(/ (from|by)$/)
      }
      expect(playFromCopy(kind, keys[0]!)).toBe(playFromCopy(kind, keys[0]!))
    }
  })
  test('compaction', () => {
    expect(describeCompaction('done', 'c', 40, 3)).toMatch(/40.*3/)
    expect(describeCompaction('done', 'c')).not.toMatch(/\{/)
    expect(describeCompaction('running', 'c')).toMatch(/…$/)
  })
  test('sub-agents', () => {
    const a = (id: string, status: SubAgentLine['status']): SubAgentLine => ({ toolCallId: id, status, activities: [], toolUseCount: 0 })
    expect(summarizeCritters([a('1', 'running'), a('2', 'running')]).tone).toBe('working')
    expect(summarizeCritters([a('1', 'running'), a('2', 'done')]).text).toMatch(/^One critter/)
    expect(summarizeCritters([a('1', 'done')]).tone).toBe('done')
    expect(summarizeCritters([a('1', 'error'), a('2', 'done')]).tone).toBe('failed')
    expect(summarizeCritters([a('1', 'done')], true).tone).toBe('stopped')
    expect(summarizeCritters([a('1', 'running'), a('2', 'running'), a('3', 'running')]).text).not.toMatch(/\{n\}/)
  })
  test('plan decisions, safety blocks and Ken', () => {
    expect(describePlanDecision('rejected', '4')).toMatch(/^Plan (rejected|shelved)/)
    expect(describeSecurityBlock('typosquat', 'reqeusts', 2)).toBe('Blocked for safety: lookalike name · reqeusts ×2')
    expect(describeSecurityBlock('nope', '')).toBe('Blocked for safety: safety rule')
    expect(describeSecurityBlock('installed-malware', 'x')).toBe('Infected package in this project, replacing it · x')
    expect(autopilotCopy('capped', 1)).toBe('Paused autopilot after 3 rounds. Take a look before I keep going.')
    expect(autopilotCopy('prompted', 1, undefined, ' fix it ')).toBe('Sending GG Coder back in:\n\nfix it')
    expect(autopilotCopy('done', 3, 'why')).toMatch(/\n\nwhy$/)
  })
})

describe('chat errors', () => {
  test('tone and copy', async () => {
    const { activeChatErrorId, chatErrorCopy, chatErrorTone } = await import('./notice-copy')
    expect(chatErrorTone({ reason: 'rate_limit' }, true)).toBe('warning')
    expect(chatErrorTone({ reason: 'boom' }, true)).toBe('error')
    expect(chatErrorTone({ reason: 'boom' }, false)).toBe('history')
    expect(chatErrorCopy({ headline: 'Ken: Too slow', scope: 'ken_error', reason: 'x', guidance: 'Wait' }, false).headline).toBe('Ken: Earlier: Too slow')
    expect(chatErrorCopy({ headline: 'Odd', reason: 'rate_limit', guidance: 'Wait a minute' }, true)).toEqual({ headline: 'Odd', guidance: 'Wait a minute' })
    expect(chatErrorCopy({ headline: 'Odd' }, true).headline).toBe('Something went wrong')
    expect(activeChatErrorId([{ id: 1, kind: 'error' }, { id: 2, kind: 'info' }])).toBe(1)
    expect(activeChatErrorId([{ id: 1, kind: 'error' }, { id: 2, kind: 'user' }])).toBeNull()
  })
})
