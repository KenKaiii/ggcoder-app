import { createContext, memo, useContext, useMemo, useState } from 'react'
import { processColor, ScrollView, ScrollViewContent, View } from 'nitro-ui-renderer'
import { Linking } from 'nitro-ui-core'
import { AccessibleView, RichTextView, type TextRun } from 'app-ggtext'
import { DRAWN_CHART_TYPES, isChartFence, parseChart } from '../../markdown/chart/chat-chart'
import { visibleBlockCount } from '../../markdown/collapse'
import { layoutMermaid } from '../../markdown/mermaid'
import { parseBlocks, parseInline, runsText, type Block, type Run } from '../../markdown/parse'
import { gapBefore, isStep, proseRuns, READ_LEADING, segmentBlocks, type ProseRun } from '../../markdown/prose'
import { cellMark, tableLayout } from '../../markdown/table'
import { texToText } from '../../markdown/tex'
import { useTheme } from '../../theme'
import { mix, over } from '../../theme/tokens'
import { Button } from '../../ui/Button'
import { toTextRuns } from '../../ui/runs'
import { contentKey, useRememberedToggle } from '../../ui/remembered'
import { Txt } from '../../ui/Txt'
import { QuietLink } from '../../ui/QuietLink'
import { Preview, type PreviewBody } from './Preview'
import { ReplyImage } from './ReplyImage'
import { ChatCard } from './ChatCard'
import { CodeBlock } from './CodeBlock'

const openLink = (url: string) => {
  if (/^https?:\/\//i.test(url)) void Linking.openURL(url).catch(() => {})
}

/** What a closed fence draws as, or null for a plain code block. Open fences stay code while they stream. */
function previewOf(block: Extract<Block, { type: 'code' }>): PreviewBody | null {
  if (block.open) return null
  const lang = block.lang.toLowerCase()
  if (lang === 'mermaid') {
    const layout = layoutMermaid(block.text)
    if (layout === null) return null
    return layout.ok ? { kind: 'diagram', diagram: layout.diagram } : { kind: 'failed', error: layout.error }
  }
  if (lang === 'html' || lang === 'htm') return { kind: 'html' }
  if (isChartFence(lang)) {
    const parsed = parseChart(block.text, lang)
    if (!parsed.ok) return { kind: 'failed', error: parsed.error }
    return DRAWN_CHART_TYPES.has(parsed.spec.type) ? { kind: 'chart', spec: parsed.spec } : null
  }
  return null
}

/** Sends a runnable prompt into the session (desktop PromptSendContext); resolves false when it didn't go. */
export const PromptSendContext = createContext<((text: string) => Promise<boolean>) | null>(null)

/**
 * A ```prompt fence Ken wrote (desktop PromptBlock): a card with the prompt and, once the
 * fence has closed, Send to GG Coder. Once sent it stays Sent, even when the row comes back.
 */
function PromptCard({ body, ready }: { body: string; ready: boolean }) {
  const onSend = useContext(PromptSendContext)
  const text = body.replace(/\n$/, '')
  const [sent, setSent] = useRememberedToggle(contentKey('prompt-sent', text), false)
  const [failed, setFailed] = useState(false)
  const send = () => {
    const prompt = text.trim()
    if (!prompt || !onSend) return
    setSent(true)
    setFailed(false)
    void onSend(prompt).then((ok) => {
      if (ok) return
      setSent(false)
      setFailed(true)
    })
  }
  return (
    <ChatCard
      label="Prompt for GG Coder"
      head={{ icon: 'send', ref: 'Prompt for GG Coder' }}
      foot={
        !ready
          ? undefined
          : sent
            ? { state: 'Sent to GG Coder', icon: 'check' }
            : {
                state: failed ? "Couldn't send it" : "Ken's suggestion",
                ...(failed ? { detail: 'try again', tone: 'error' as const } : {}),
                actions: <Button label="Send to GG Coder" kind="primary" size="sm" onPress={send} disabled={!onSend} haptic="medium" />,
              }
      }
    >
      <Txt variant="body" tone="text" lineHeight={22}>{text}</Txt>
    </ChatCard>
  )
}

function Fence({ block }: { block: Extract<Block, { type: 'code' }> }) {
  const body = useMemo(() => previewOf(block), [block])
  if (block.lang.toLowerCase() === 'prompt') return <PromptCard body={block.text} ready={!block.open} />
  // A finished ```math block is a formula; while it streams, it's code.
  if (block.lang.toLowerCase() === 'math' && !block.open) return <MathBlock tex={block.text} />
  return body ? <Preview lang={block.lang} source={block.text} body={body} /> : <CodeBlock lang={block.lang} text={block.text} filename={block.filename} />
}

/** Display math on its own line (desktop MathFormula block): centred; TeX the phone can't read shows as code. */
function MathBlock({ tex, text }: { tex: string; text?: string | null }) {
  const t = useTheme()
  const shown = useMemo(() => (text !== undefined ? text : texToText(tex)), [tex, text])
  if (shown === null) return <CodeBlock lang="latex" text={tex} />
  return (
    <AccessibleView isElement label={shown.replace(/\n/g, ', ')}>
      <ScrollView showsHorizontalScrollIndicator={false} layout={{ flex: 0, flexDirection: 'row', marginVertical: t.space.xs }}>
        {/* Sans at the read size runs under 0.62em a character; the content needs a width to scroll. */}
        <ScrollViewContent layout={{ width: Math.ceil(Math.max(...shown.split('\n').map((l) => Array.from(l).length)) * t.type.read * 0.62), flexGrow: 1, justifyContent: 'center', flexDirection: 'row' }}>
          <View layout={{ gap: 2 }}>
            {shown.split('\n').map((line, i) => (
              <Txt key={i} variant="read" tone="text">{line}</Txt>
            ))}
          </View>
        </ScrollViewContent>
      </ScrollView>
    </AccessibleView>
  )
}

/** A table cell's sans at the body size: about this many points a character, for column widths. */
const TABLE_CHAR = 7.5

/**
 * A reply's table as a grid (desktop .md-table): columns as wide as their longest cell (64–240pt,
 * wrapping between words), hairlines between rows, a dim header; it scrolls sideways when wide.
 * A comparison colours ✓ in the success ink and — muted, and centres its option columns.
 */
function Table({ rows }: { rows: string[][] }) {
  const t = useTheme()
  const { widths, comparison } = useMemo(() => tableLayout(rows, TABLE_CHAR), [rows])
  const code = over(t.c.washStrong, t.c.panel)
  const cell = (raw: string, r: number, c: number) => {
    const centred = comparison && c > 0
    const mark = comparison && r > 0 ? cellMark(raw.trim()) : null
    const runs = parseInline(raw)
    // Most cells are plain words: a label draws them for a fraction of what a text view costs, and a table has many.
    const plain = runs.every((run) => !run.bold && !run.italic && !run.code && !run.strike && !run.link)
    return (
      <View key={c} layout={{ width: widths[c], paddingHorizontal: 10, paddingVertical: t.space.sm, ...(centred ? { alignItems: 'center' } : {}) }}>
        {mark ? (
          <AccessibleView isElement label={mark === 'yes' ? 'yes' : 'no'}>
            <Txt variant="body" color={mark === 'yes' ? t.c.success : t.c.textMuted}>{raw.trim()}</Txt>
          </AccessibleView>
        ) : plain ? (
          <Txt variant="body" color={r === 0 ? t.c.textDim : t.c.textSecondary} lineHeight={Math.round(t.type.body * 1.45)}>{runsText(runs)}</Txt>
        ) : (
          <RichTextView
            runs={toTextRuns(r === 0 ? runs.map((run) => ({ ...run, color: t.c.textDim })) : runs)}
            fontSize={t.type.body}
            lineHeightMultiple={1.45}
            color={r === 0 ? t.c.textDim : t.c.textSecondary}
            linkColor={t.c.text}
            codeBackground={code}
            monoFont={t.mono}
            onLinkPress={openLink}
          />
        )}
      </View>
    )
  }
  return (
    <AccessibleView label={comparison ? 'Comparison table' : 'Table'}>
      <ScrollView showsHorizontalScrollIndicator={false} layout={{ flex: 0, flexDirection: 'row' }}>
        {/* The layout engine never widens scroll content to fit, so it gets the columns' width. */}
        <ScrollViewContent layout={{ width: widths.reduce((a, b) => a + b, 0) }}>
          {rows.map((row, r) => (
            <View key={r}>
              <View layout={{ flexDirection: 'row' }}>{widths.map((_, c) => cell(row[c] ?? '', r, c))}</View>
              <View layout={{ height: 1 }} style={{ background: r === 0 ? t.c.border : t.c.hairline }} />
            </View>
          ))}
        </ScrollViewContent>
      </ScrollView>
    </AccessibleView>
  )
}

interface ParagraphProps {
  runs: Run[]
  scale?: number
  tone?: string
  /** Added words wipe in and cool from heat (a streaming reply). */
  ink?: boolean
  leading?: number
}

const sameRun = (a: Run, b: Run) => a.text === b.text && a.bold === b.bold && a.italic === b.italic && a.code === b.code && a.strike === b.strike && a.link === b.link
// A streaming reply re-parses every commit: a block whose text didn't change keeps its native text as it is.
const sameParagraph = (a: ParagraphProps, b: ParagraphProps) =>
  a.scale === b.scale && a.tone === b.tone && a.ink === b.ink && a.leading === b.leading && a.runs.length === b.runs.length && a.runs.every((r, i) => sameRun(r, b.runs[i]!))

const Paragraph = memo(function Paragraph({ runs, scale = 1, tone, ink = false, leading = READ_LEADING }: ParagraphProps) {
  const t = useTheme()
  // Italics read a step quieter (desktop .markdown em).
  const quiet: (Run & { color?: string })[] = runs.some((r) => r.italic) ? runs.map((r) => (r.italic ? { ...r, color: t.c.textSecondary } : r)) : runs
  return (
    <RichTextView
      runs={toTextRuns(quiet, scale)}
      ink={ink}
      heatColor={t.c.heat}
      fontSize={t.type.read}
      lineHeightMultiple={leading}
      color={tone ?? t.c.text}
      linkColor={t.c.text}
      codeBackground={over(t.c.washStrong, t.c.panel)}
      monoFont={t.mono}
      onLinkPress={openLink}
    />
  )
}, sameParagraph)

const sameProseRun = (a: ProseRun, b: ProseRun) =>
  sameRun(a, b) && a.marker === b.marker && a.scale === b.scale && a.leading === b.leading && a.gapBefore === b.gapBefore && a.indent === b.indent && a.firstIndent === b.firstIndent && a.heading === b.heading

/**
 * A run of paragraphs, headings and bullets as one native text (markdown/prose.ts): their gaps, indents
 * and line heights are paragraph styles, so a long reply costs a few text views, not one per block.
 */
const Prose = memo(
  function Prose({ runs, ink = false }: { runs: ProseRun[]; ink?: boolean }) {
    const t = useTheme()
    const dim = processColor(t.c.textDim)
    // Italics read a step quieter (desktop .markdown em).
    const quiet = processColor(t.c.textSecondary)
    const text: TextRun[] = runs.map((r) => ({
      text: r.text,
      bold: r.bold ?? false,
      italic: r.italic ?? false,
      code: r.code ?? false,
      strike: r.strike ?? false,
      scale: r.scale,
      leading: r.leading,
      gapBefore: r.gapBefore,
      ...(r.marker ? { color: dim } : r.italic ? { color: quiet } : {}),
      ...(r.link ? { link: r.link } : {}),
      ...(r.indent !== undefined ? { indent: r.indent, firstIndent: r.firstIndent ?? r.indent } : {}),
      ...(r.heading !== undefined ? { heading: r.heading } : {}),
    }))
    return (
      <RichTextView
        runs={text}
        ink={ink}
        heatColor={t.c.heat}
        fontSize={t.type.read}
        lineHeightMultiple={READ_LEADING}
        color={t.c.text}
        linkColor={t.c.text}
        codeBackground={over(t.c.washStrong, t.c.panel)}
        monoFont={t.mono}
        onLinkPress={openLink}
      />
    )
  },
  (a, b) => a.ink === b.ink && a.runs.length === b.runs.length && a.runs.every((r, i) => sameProseRun(r, b.runs[i]!)),
)

/** A block's text, for the fold's size budget. */
function blockText(b: Block): string {
  switch (b.type) {
    case 'code':
      return b.text
    case 'table':
      return b.rows.map((r) => r.join(' ')).join('\n')
    // An inline image's data URL is pixels, not reading: it doesn't fill the budget.
    case 'image':
      return b.alt || b.src.slice(0, 200)
    case 'rule':
      return '---'
    case 'math':
      return b.tex
    default:
      return runsText(b.runs)
  }
}

/**
 * A reply's markdown as native text: selectable paragraphs, headings, lists,
 * quotes, tables and code blocks. `ink` wipes in the words a live reply adds to its prose.
 */
export const Markdown = memo(function Markdown({ text, ink = false }: { text: string; ink?: boolean }) {
  const t = useTheme()
  const blocks = useMemo(() => parseBlocks(text), [text])
  // A reply past 8 KB shows its leading blocks until asked (desktop collapse.ts); the choice outlives a recycled row.
  const visibleCount = useMemo(() => visibleBlockCount(blocks.map(blockText)), [blocks])
  const [expanded, setExpanded] = useRememberedToggle(visibleCount < blocks.length ? contentKey('markdown', text) : null, false)
  const folded = !expanded && visibleCount < blocks.length
  const shown = folded ? blocks.slice(0, visibleCount) : blocks
  const segments = useMemo(() => segmentBlocks(shown).map((seg) => (seg.kind === 'prose' ? { ...seg, runs: proseRuns(seg.blocks) } : seg)), [shown])
  return (
    <View>
      {segments.map((seg) => {
        const gap = gapBefore(shown[seg.at - 1], shown[seg.at]!)
        const body = seg.kind === 'prose' ? <Prose runs={seg.runs} ink={ink} /> : block(seg.block, seg.at)
        return gap > 0 ? <View key={seg.at} layout={{ marginTop: gap }}>{body}</View> : <View key={seg.at}>{body}</View>
      })}
      {folded && <QuietLink label={`Show full output (${blocks.length - visibleCount} more blocks)`} onPress={() => setExpanded(true)} layout={{ marginTop: t.space.xs }} />}
    </View>
  )

  function block(b: Block, i: number): React.ReactNode {
        switch (b.type) {
          case 'item': {
            const bullet = b.marker.replace(/[.)]$/, '')
            if (isStep(b)) {
              // A step row: the number in a well, the text beside it, hairlines above and below (desktop ol > li).
              return (
                <View key={i}>
                  {!isStep(shown[i - 1]) && <View layout={{ height: 1 }} style={{ background: t.c.hairline }} />}
                  <View layout={{ flexDirection: 'row', gap: 14, paddingVertical: 10 }}>
                    <View layout={{ width: 28, height: 22, marginTop: Math.round((t.type.read * READ_LEADING - 22) / 2), alignItems: 'center', justifyContent: 'center' }} style={{ background: over(t.c.well, t.c.panel), cornerRadius: t.radius.inline }}>
                      <Txt variant="caption" tone="text" fontWeight="bold" lineHeight={13}>{bullet}</Txt>
                    </View>
                    <View layout={{ flex: 1 }}>
                      <Paragraph runs={b.runs} ink={ink} />
                    </View>
                  </View>
                  <View layout={{ height: 1 }} style={{ background: t.c.hairline }} />
                </View>
              )
            }
            // Any other item is prose (markdown/prose.ts).
            return null
          }
          case 'quote':
            return (
              <View key={i} layout={{ flexDirection: 'row', gap: t.space.md }}>
                <View layout={{ width: 2 }} style={{ background: mix(t.c.panel, t.c.text, 0.18) }} />
                <View layout={{ flex: 1 }}>
                  <Paragraph runs={b.runs} tone={t.c.textSecondary} ink={ink} />
                </View>
              </View>
            )
          case 'code':
            return b.inItem ? (
              <View key={i} layout={{ paddingLeft: t.space.xl + t.space.xs }}>
                <Fence block={b} />
              </View>
            ) : (
              <Fence key={i} block={b} />
            )
          case 'image':
            return <ReplyImage key={i} src={b.src} alt={b.alt} />
          case 'table':
            return <Table key={i} rows={b.rows} />
          case 'rule':
            return <View key={i} layout={{ height: 1, marginVertical: t.space.sm }} style={{ background: mix(t.c.panel, t.c.text, 0.1) }} />
          case 'math':
            return <MathBlock key={i} tex={b.tex} text={b.text} />
        }
  }
})
