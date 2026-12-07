// Fresh words land in heat and cool to the text colour (DESIGN.md › Heat).
// The live reply knows when each chunk landed; the tail of the rendered text
// gets the warmth of the chunk it came from.
import { mix } from '../theme/tokens'
import type { StreamMark } from '../store/types'
import { wordCooling } from '../ascii/heat'
import type { Run } from './parse'

export interface HeatSpan {
  /** Characters counted back from the end of the text. */
  fromEnd: number
  /** 0 fresh heat … 1 plain text. */
  cooling: number
}

/** The warm tail of a live reply: one span per chunk still cooling, newest last. */
export function heatSpans(marks: readonly StreamMark[] | undefined, textLength: number, now: number, heatMs: number): HeatSpan[] {
  if (!marks?.length) return []
  const spans: HeatSpan[] = []
  for (const m of marks) {
    // Quarter steps: a colour that moves every tick reads as noise, not a glow.
    const cooling = Math.round(wordCooling(now - m.at, heatMs) * 4) / 4
    if (cooling >= 1) continue
    spans.push({ fromEnd: textLength - m.from, cooling })
  }
  return spans
}

/** Colours the last characters of `runs` by the spans (counted from the end). */
export function heatRuns(runs: readonly Run[], spans: readonly HeatSpan[], heat: string, text: string): (Run & { color?: string })[] {
  if (spans.length === 0) return runs as Run[]
  const total = runs.reduce((n, r) => n + r.text.length, 0)
  // Each rendered char's colour: the newest span that covers it. One mix per span, not per char.
  const mixed = new Map<HeatSpan, string>()
  const colorAt = (fromEnd: number): string | undefined => {
    let best: HeatSpan | undefined
    for (const s of spans) if (fromEnd <= s.fromEnd && (!best || s.fromEnd < best.fromEnd)) best = s
    if (!best) return undefined
    let color = mixed.get(best)
    if (color === undefined) {
      color = mix(heat, text, best.cooling)
      mixed.set(best, color)
    }
    return color
  }
  const out: (Run & { color?: string })[] = []
  let pos = 0
  for (const r of runs) {
    let start = 0
    let current = colorAt(total - pos)
    for (let i = 1; i <= r.text.length; i++) {
      const c = i < r.text.length ? colorAt(total - (pos + i)) : undefined
      if (i < r.text.length && c === current) continue
      const piece = r.text.slice(start, i)
      out.push(current ? { ...r, text: piece, color: current } : { ...r, text: piece })
      start = i
      current = c
    }
    pos += r.text.length
  }
  return out
}
