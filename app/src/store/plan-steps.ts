// `[DONE:n]` markers in GG's text become "Step n completed" rows, and a plan row
// takes its outcome. Ported from the desktop (gg-app/src/plan-steps.ts,
// plan-outcome.ts); change both together.
import type { PlanDecision } from './notice-copy'
import type { Item } from './types'

export type DisplaySegment = { kind: 'text'; text: string } | { kind: 'done'; stepNum: number }

const MARKER = '`?\\[DONE:(\\d+)\\]`?'

function hasRenderableText(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text)
}

/** Text split on `[DONE:n]`; fragments with no letters or numbers (a stray backtick) are dropped. */
export function segmentDoneMarkers(text: string): DisplaySegment[] {
  const segments: DisplaySegment[] = []
  let lastIdx = 0
  for (const match of text.matchAll(new RegExp(MARKER, 'gi'))) {
    const idx = match.index ?? 0
    const before = text.slice(lastIdx, idx)
    if (hasRenderableText(before)) segments.push({ kind: 'text', text: before })
    segments.push({ kind: 'done', stepNum: parseInt(match[1]!, 10) })
    lastIdx = idx + match[0].length
  }
  const after = text.slice(lastIdx)
  if (hasRenderableText(after)) segments.push({ kind: 'text', text: after })
  return segments
}

export function hasDoneMarker(text: string): boolean {
  return new RegExp(MARKER, 'i').test(text)
}

/** What a plan's PLAN MODE banner becomes once it's decided: past tense, so history stays true. */
export const PLAN_OUTCOME_WORD: Readonly<Record<PlanDecision, string>> = {
  accepted: 'APPROVED',
  feedback: 'REVISED',
  rejected: 'SHELVED',
}

/** Each plan row's latest decision (a revised plan comes back without a new plan row). */
export function planOutcomes(items: readonly Item[]): Map<number, PlanDecision> {
  const out = new Map<number, PlanDecision>()
  let open: number | null = null
  for (const it of items) {
    if (it.kind === 'plan') open = it.id
    else if (it.kind === 'plan_decision' && open !== null) out.set(open, it.decision === 'revise' ? 'feedback' : it.decision)
  }
  return out
}
