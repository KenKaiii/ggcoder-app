// Realistic agent replies and event streams for bench.config.ts.
const SECTION = (n: number) => `## Step ${n}: wire the **session store** to the list

The \`reduceSession\` reducer copies the items array on every \`text_delta\`, so a long run with *hundreds* of rows pays for it on each chunk. See [the desktop port](https://example.com/gg-app/src/useAgentEvents.ts) and @Pip's note on snake_case_names staying literal.

- First, keep **one** \`Draft\` per event and only copy \`items\` when a row changes
- Then measure with \`bench -q\`: the p50 should drop by _at least_ a third
  - nested detail with \`inline code\` and a link https://github.com/kenkai/ggcoder
- [x] Done: the tool strip caps at 40 rows
- [ ] Still open: the subagent group

1. Parse the reply once per commit
2. Segment prose into one native text
3. Draw the rest as blocks

| Option | Fast | Safe | Notes |
|---|---|---|---|
| Cache by text | ✓ | ✓ | LRU of 200 |
| Incremental parse | ✓ | — | needs a stable prefix |

\`\`\`ts title=src/store/session.ts
export function appendAssistant(chunk: string): void {
  const at = this.index(run.streamingId)
  this.items[at] = { ...current, text: current.text + chunk }
}
\`\`\`

The cost is $O(n^2)$ in the worst case, and $$\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}$$ shows why. Prices like $5 and $10 stay text.

> A quote with **bold** and a \`code span\`, carried over
> two lines.

`
export function reply(chars: number): string {
  let s = 'Here is what I changed and why, step by step.\n\n'
  for (let n = 1; s.length < chars; n++) s += SECTION(n)
  return s.slice(0, chars)
}

/** One long paragraph: what a model writes when it doesn't break lines. */
export function longParagraph(chars: number): string {
  const words = 'The **reducer** copies `items` on every delta, so a long run pays for it each chunk; see [docs](https://example.com) and _why_ it matters for @Pip. '
  let s = ''
  while (s.length < chars) s += words
  return s.slice(0, chars)
}

/** The commits a streaming reply goes through: every ~`step` characters, as the 33 ms reveal commits them. */
export function commits(text: string, step: number): string[] {
  const out: string[] = []
  for (let i = step; i < text.length; i += step) out.push(text.slice(0, i))
  out.push(text)
  return out
}

export const MERMAID = `flowchart TD
  A[Phone opens chat] --> B{Paired?}
  B -->|yes| C[Connect relay]
  B -->|no| D[Pair screen]
  C --> E[Handshake]
  E --> F[Open session]
  F --> G[Stream events]
  G --> H[Reduce]
  H --> I[Render rows]
  I --> G
  D --> C`

export const CHART = `type: line
title: Daily active
unit: USD
${['date,Web,App,Phone', ...Array.from({ length: 365 }, (_, i) => `2026-${String(1 + Math.floor(i / 31) % 12).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')},${100 + i},${80 + (i % 50)},${30 + (i % 17)}`)].join('\n')}`

export const TEX = ['\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}', '\\alpha^2 + \\beta^2 \\leq \\gamma_{max}', '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', 'f(x) = \\int_0^\\infty e^{-x^2} dx', '\\sqrt{x^2 + y^2} \\approx \\hat{r}']
