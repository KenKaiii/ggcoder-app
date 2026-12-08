import { memo, useMemo, useState } from 'react'
import { ScrollView, ScrollViewContent, View } from 'nitro-ui-renderer'
import { Linking } from 'nitro-ui-core'
import { AccessibleView, RichTextView } from 'app-ggtext'
import { DRAWN_CHART_TYPES, isChartFence, parseChart } from '../../markdown/chart/chat-chart'
import { CODE_MOUNT_LINES, codeLines, visibleBlockCount } from '../../markdown/collapse'
import { heatRuns, type HeatSpan } from '../../markdown/heat'
import { layoutMermaid } from '../../markdown/mermaid'
import { parseBlocks, runsText, type Block, type Run } from '../../markdown/parse'
import { clipboard, haptic } from '../../platform'
import { useTheme } from '../../theme'
import { over } from '../../theme/tokens'
import { Button, IconButton } from '../../ui/Button'
import { monoRuns, toTextRuns } from '../../ui/runs'
import { Txt } from '../../ui/Txt'
import { Preview, type PreviewBody } from './Preview'
import { ReplyImage } from './ReplyImage'

const openLink = (url: string) => {
  if (/^https?:\/\//i.test(url)) void Linking.openURL(url).catch(() => {})
}

function CodeBlock({ block }: { block: Extract<Block, { type: 'code' }> }) {
  const t = useTheme()
  const [showAll, setShowAll] = useState(false)
  // A dump past CODE_MOUNT_LINES shows its head until asked (desktop CodeBlock).
  const lines = useMemo(() => codeLines(block.text), [block.text])
  const cut = !showAll && lines.length > CODE_MOUNT_LINES
  const shown = cut ? lines.slice(0, CODE_MOUNT_LINES).join('\n') : block.text
  const copy = () => {
    clipboard.set(block.text)
    haptic('success')
  }
  return (
    <View layout={{ marginVertical: t.space.xs }} style={{ background: over(t.c.codeBg, t.c.glass), cornerRadius: t.radius.control }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', paddingLeft: t.space.md, height: 36 }}>
        <Txt variant="caption" tone="textDim" mono layout={{ flex: 1 }}>{block.lang || 'code'}</Txt>
        <IconButton icon="copy" label="Copy code" tone="textDim" onPress={copy} />
      </View>
      <ScrollView showsHorizontalScrollIndicator={false} layout={{ flex: 0 }}>
        <ScrollViewContent layout={{ flexDirection: 'row', paddingHorizontal: t.space.md, paddingBottom: t.space.md }}>
          <RichTextView
            runs={monoRuns([{ text: shown || ' ', color: t.c.text }])}
            fontSize={t.type.meta + 1}
            lineHeightMultiple={1.4}
            monoFont={t.mono}
            codeBackground="rgba(0,0,0,0)"
            color={t.c.text}
          />
        </ScrollViewContent>
      </ScrollView>
      {cut && <Button label={`Show all ${lines.length} lines`} kind="text" onPress={() => setShowAll(true)} layout={{ alignSelf: 'flex-start', marginLeft: t.space.xs, marginBottom: t.space.xs }} />}
    </View>
  )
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

function Fence({ block }: { block: Extract<Block, { type: 'code' }> }) {
  const body = useMemo(() => previewOf(block), [block])
  return body ? <Preview lang={block.lang} source={block.text} body={body} /> : <CodeBlock block={block} />
}

function Table({ rows }: { rows: string[][] }) {
  const t = useTheme()
  const widths = rows[0]?.map((_, c) => Math.min(28, Math.max(...rows.map((r) => (r[c] ?? '').length)))) ?? []
  const line = (r: string[]) => r.map((cell, c) => cell.slice(0, widths[c]).padEnd(widths[c] ?? 0)).join('  ')
  const text = [line(rows[0] ?? []), widths.map((w) => '─'.repeat(w)).join('  '), ...rows.slice(1).map(line)].join('\n')
  return (
    <ScrollView showsHorizontalScrollIndicator={false} layout={{ flex: 0, marginVertical: t.space.xs }}>
      <ScrollViewContent layout={{ flexDirection: 'row' }}>
        <RichTextView runs={monoRuns([{ text, color: t.c.textSecondary }])} fontSize={t.type.meta + 1} lineHeightMultiple={1.4} monoFont={t.mono} codeBackground="rgba(0,0,0,0)" />
      </ScrollViewContent>
    </ScrollView>
  )
}

function Paragraph({ runs, scale = 1, tone, heat }: { runs: Run[]; scale?: number; tone?: string; heat?: HeatSpan[] }) {
  const t = useTheme()
  const colored = heat?.length ? heatRuns(runs, heat, t.c.heat, tone ?? t.c.text) : runs
  return (
    <RichTextView
      runs={toTextRuns(colored, scale)}
      fontSize={t.type.read}
      lineHeightMultiple={t.type.readLeading}
      color={tone ?? t.c.text}
      linkColor={t.c.bright}
      codeBackground={over(t.c.codeBg, t.c.glass)}
      monoFont={t.mono}
      onLinkPress={openLink}
    />
  )
}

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
    default:
      return runsText(b.runs)
  }
}

/**
 * A reply's markdown as native text: selectable paragraphs, headings, lists,
 * quotes, tables and code blocks. `heat` warms the newest words of a live reply.
 */
export const Markdown = memo(function Markdown({ text, heat }: { text: string; heat?: HeatSpan[] }) {
  const t = useTheme()
  const blocks = useMemo(() => parseBlocks(text), [text])
  // A reply past 8 KB shows its leading blocks until asked (desktop collapse.ts).
  const [expanded, setExpanded] = useState(false)
  const visibleCount = useMemo(() => visibleBlockCount(blocks.map(blockText)), [blocks])
  const folded = !expanded && visibleCount < blocks.length
  const shown = folded ? blocks.slice(0, visibleCount) : blocks
  const last = blocks.length - 1
  return (
    <View layout={{ gap: t.space.sm }}>
      {shown.map((b, i) => {
        const warm = i === last ? heat : undefined
        switch (b.type) {
          case 'heading':
            return (
              <AccessibleView key={i} isElement role="header" label={runsText(b.runs)}>
                <Paragraph runs={b.runs.map((r) => ({ ...r, bold: true }))} scale={b.level <= 1 ? 1.3 : b.level === 2 ? 1.15 : 1.05} tone={t.c.bright} {...(warm ? { heat: warm } : {})} />
              </AccessibleView>
            )
          case 'paragraph':
            return <Paragraph key={i} runs={b.runs} {...(warm ? { heat: warm } : {})} />
          case 'item': {
            const bullet = b.task ? (b.done ? '☑' : '☐') : b.ordered ? b.marker : '•'
            return (
              <View key={i} layout={{ flexDirection: 'row', gap: t.space.sm, paddingLeft: b.depth * t.space.lg }}>
                <Txt variant="read" tone="textDim" mono={!b.ordered} layout={{ minWidth: 16 }}>{bullet}</Txt>
                <View layout={{ flex: 1 }}>
                  <Paragraph runs={b.runs} {...(warm ? { heat: warm } : {})} />
                </View>
              </View>
            )
          }
          case 'quote':
            return (
              <View key={i} layout={{ flexDirection: 'row', gap: t.space.md }}>
                <View layout={{ width: 2 }} style={{ background: t.c.hairline }} />
                <View layout={{ flex: 1 }}>
                  <Paragraph runs={b.runs} tone={t.c.textSecondary} />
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
            return <View key={i} layout={{ height: 1, marginVertical: t.space.sm }} style={{ background: t.c.hairline }} />
        }
      })}
      {folded && <Button label={`Show full output (${blocks.length - visibleCount} more blocks)`} onPress={() => setExpanded(true)} layout={{ alignSelf: 'flex-start', minHeight: t.space.row }} />}
    </View>
  )
})
