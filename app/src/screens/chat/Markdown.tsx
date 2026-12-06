import { memo, useMemo } from 'react'
import { ScrollView, ScrollViewContent, View } from 'nitro-ui-renderer'
import { Linking } from 'nitro-ui-core'
import { AccessibleView, RichTextView } from 'app-ggtext'
import { heatRuns, type HeatSpan } from '../../markdown/heat'
import { parseBlocks, runsText, type Block, type Run } from '../../markdown/parse'
import { clipboard, haptic } from '../../platform'
import { useTheme } from '../../theme'
import { over } from '../../theme/tokens'
import { IconButton } from '../../ui/Button'
import { monoRuns, toTextRuns } from '../../ui/runs'
import { Txt } from '../../ui/Txt'

const openLink = (url: string) => {
  if (/^https?:\/\//i.test(url)) void Linking.openURL(url).catch(() => {})
}

function CodeBlock({ block }: { block: Extract<Block, { type: 'code' }> }) {
  const t = useTheme()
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
            runs={monoRuns([{ text: block.text || ' ', color: t.c.text }])}
            fontSize={t.type.meta + 1}
            lineHeightMultiple={1.4}
            monoFont={t.mono}
            codeBackground="rgba(0,0,0,0)"
            color={t.c.text}
          />
        </ScrollViewContent>
      </ScrollView>
    </View>
  )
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

/**
 * A reply's markdown as native text: selectable paragraphs, headings, lists,
 * quotes, tables and code blocks. `heat` warms the newest words of a live reply.
 */
export const Markdown = memo(function Markdown({ text, heat }: { text: string; heat?: HeatSpan[] }) {
  const t = useTheme()
  const blocks = useMemo(() => parseBlocks(text), [text])
  const last = blocks.length - 1
  return (
    <View layout={{ gap: t.space.sm }}>
      {blocks.map((b, i) => {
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
            return <CodeBlock key={i} block={b} />
          case 'table':
            return <Table key={i} rows={b.rows} />
          case 'rule':
            return <View key={i} layout={{ height: 1, marginVertical: t.space.sm }} style={{ background: t.c.hairline }} />
        }
      })}
    </View>
  )
})
