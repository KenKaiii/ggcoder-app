import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ScrollView, ScrollViewContent, Text, View, type ViewRef } from 'nitro-ui-renderer'
import { RichTextView, WebPageView } from 'app-ggtext'
import { chartMarkup, type ChartInks } from '../../markdown/chart/chart-svg'
import type { ChartSpec } from '../../markdown/chart/chat-chart'
import { htmlPreviewDocument } from '../../markdown/html-preview'
import type { Diagram as DiagramData } from '../../markdown/mermaid'
import { languageLabel } from '../../markdown/code-language'
import { useTheme, type Theme } from '../../theme'
import { mix } from '../../theme/tokens'
import { monoWidth } from '../../ui/mono-width'
import { monoRuns } from '../../ui/runs'
import { Tap } from '../../ui/Tap'
import { contentKey, useRememberedToggle } from '../../ui/remembered'
import { Txt } from '../../ui/Txt'
import { CodeFrame, CodeLines, CodeTabs, useCopy } from './CodeBlock'
import { Diagram } from './Diagram'

/** A page in the chat grows with its content up to here, then scrolls inside (desktop: 420). */
const PAGE_MAX = 480
const PAGE_FIRST = 160
const PAGE_INSET = 12

/** Last height per page, so a thread opened again (or a recycled row) paints at its real height. */
const heights = new Map<string, number>()
const HEIGHTS_KEEP = 64
function rememberHeight(key: string, height: number): void {
  heights.delete(key)
  heights.set(key, height)
  if (heights.size > HEIGHTS_KEEP) heights.delete(heights.keys().next().value!)
}
/** Every reply has the same column; the last one measured lets the next chart draw at once. */
let lastWidth = 0

export type PreviewBody = { kind: 'diagram'; diagram: DiagramData } | { kind: 'html' } | { kind: 'chart'; spec: ChartSpec } | { kind: 'failed'; error: string }

/** The theme's chart inks: Play's tints in the desktop's order (App.css --chart-*). */
function chartInks(t: Theme): ChartInks {
  const p = t.play.tint
  return { series: [p.sky, p.butter, p.sage, p.lilac, p.sand, p.mint, p.rose, p.peri], other: p.steel, text: t.c.text, muted: t.c.textMuted, grid: t.c.hairline, baseline: t.c.border }
}

/** A static page at its own height (cached by source), scrolling inside past PAGE_MAX. */
function Page({ html, cacheKey }: { html: string; cacheKey: string }) {
  const t = useTheme()
  const [height, setHeight] = useState(() => heights.get(cacheKey) ?? PAGE_FIRST)
  return (
    <WebPageView
      html={html}
      scrollEnabled={height > PAGE_MAX}
      onContentHeight={(h) => {
        rememberHeight(cacheKey, h)
        setHeight(h)
      }}
      layout={{ height: Math.min(PAGE_MAX, height) }}
      style={{ background: t.c.field }}
    />
  )
}

/** A word on the diagram's rule (desktop .mermaid-act): dim Cascadia, a 44pt hit. */
function RuleKey({ label, spoken, onPress }: { label: string; spoken: string; onPress: () => void }) {
  const t = useTheme()
  return (
    <Tap onPress={onPress} label={spoken} layout={{ justifyContent: 'center', paddingHorizontal: t.space.xs }}>
      <Text font={t.mono} fontSize={12} lineHeight={17} color={t.c.textMuted}>{label}</Text>
    </Tap>
  )
}

/** Under a diagram (desktop .mermaid-rule): a rule holding "mermaid · source · copy". */
function MermaidRule({ source, showSource, onToggleSource }: { source: string; showSource?: boolean; onToggleSource?: () => void }) {
  const t = useTheme()
  const [copied, copy] = useCopy(source)
  const line = <View layout={{ flex: 1, height: 1 }} style={{ background: mix(t.c.panel, t.c.text, 0.22) }} />
  const dot = <Text font={t.mono} fontSize={12} lineHeight={17} color={t.c.textMuted}>·</Text>
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
      {line}
      <Text font={t.mono} fontSize={12} lineHeight={17} color={t.c.textMuted}>mermaid</Text>
      {onToggleSource && (
        <>
          {dot}
          <RuleKey label={showSource ? 'diagram' : 'source'} spoken={showSource ? 'Show the diagram' : 'Show the source'} onPress={onToggleSource} />
        </>
      )}
      {dot}
      <RuleKey label={copied ? 'copied' : 'copy'} spoken={copied ? 'Copied' : 'Copy the source'} onPress={copy} />
      {line}
    </View>
  )
}

/** The source as written, in dim Cascadia, scrolling sideways. */
function Source({ text }: { text: string }) {
  const t = useTheme()
  return (
    <ScrollView showsHorizontalScrollIndicator={false} layout={{ flex: 0, flexDirection: 'row' }}>
      <ScrollViewContent layout={{ flexDirection: 'row', width: monoWidth(text.trim() || ' ', 13) }}>
        <RichTextView runs={monoRuns([{ text: text.trim() || ' ', color: t.c.textSecondary }])} fontSize={13} lineHeightMultiple={19 / 13} monoFont={t.mono} codeBackground="rgba(0,0,0,0)" color={t.c.textSecondary} />
      </ScrollViewContent>
    </ScrollView>
  )
}

/** A mermaid diagram straight on the reply (desktop MermaidBlock): no box, centred, over its rule. */
function Mermaid({ source, body }: { source: string; body: Extract<PreviewBody, { kind: 'diagram' | 'failed' }> }) {
  const t = useTheme()
  const [showSource, setShowSource] = useRememberedToggle(contentKey('mermaid', source), false)
  if (body.kind === 'failed') {
    return (
      <View layout={{ gap: t.space.sm, marginVertical: t.space.xs }}>
        {/* ui-design: keep middot-join — the desktop MermaidBlock's own failure line and "source · copy" rule (the user's Ruled design-lab pick) */}
        <Text font={t.mono} fontSize={12} lineHeight={17} color={t.c.textMuted}>{`× couldn't draw this · ${body.error}`}</Text>
        <Source text={source} />
        <MermaidRule source={source} />
      </View>
    )
  }
  return (
    <View layout={{ gap: t.space.sm, marginVertical: t.space.xs }}>
      {showSource ? <Source text={source} /> : <Diagram diagram={body.diagram} background={t.c.panel} />}
      <MermaidRule source={source} showSource={showSource} onToggleSource={() => setShowSource(!showSource)} />
    </View>
  )
}

const TABS = [
  { id: 'preview', label: 'Preview' },
  { id: 'code', label: 'Code' },
] as const

/**
 * A fence that draws as something (desktop CodePreview). A mermaid diagram sits on the reply;
 * a chart or an html page takes the code block's frame with Preview and Code tabs. A fence that
 * can't be drawn says why and shows its code.
 */
export function Preview({ lang, source, body }: { lang: string; source: string; body: PreviewBody }) {
  if (lang.toLowerCase() === 'mermaid' && (body.kind === 'diagram' || body.kind === 'failed')) return <Mermaid source={source} body={body} />
  return <DrawnFence lang={lang} source={source} body={body} />
}

function DrawnFence({ lang, source, body }: { lang: string; source: string; body: PreviewBody }) {
  const t = useTheme()
  const failed = body.kind === 'failed'
  const [view, setView] = useState<'preview' | 'code'>(failed ? 'code' : 'preview')
  const host = useRef<ViewRef>(null)
  const [width, setWidth] = useState(lastWidth)
  useEffect(() => {
    const id = setTimeout(() => {
      const w = Math.round(host.current?.getFrame().width ?? 0)
      if (w > 0) {
        lastWidth = w
        setWidth(w)
      }
    }, 0)
    return () => clearTimeout(id)
  }, [])

  const page = useMemo(() => {
    const base = { scheme: t.name, background: t.c.field, text: t.c.text } as const
    if (body.kind === 'html') return htmlPreviewDocument(source, base)
    if (body.kind === 'chart' && width > 0) return htmlPreviewDocument(chartMarkup(body.spec, width - 2 * PAGE_INSET, chartInks(t)), { ...base, padding: PAGE_INSET })
    return null
  }, [body, source, width, t])

  let content: ReactNode
  if (failed || view === 'code') content = <CodeLines text={source} wrapped={false} />
  else if (page) content = <Page html={page} cacheKey={`${body.kind}:${width}:${source}`} />
  else content = <View layout={{ height: heights.get(`${body.kind}:${width}:${source}`) ?? PAGE_FIRST }} />

  return (
    <View ref={host}>
      <CodeFrame tag={languageLabel(lang)} copyText={source} keys={failed ? undefined : <CodeTabs tabs={TABS} value={view} onChange={setView} />}>
        {failed && <Txt variant="meta" tone="textMuted" layout={{ paddingHorizontal: 10, paddingVertical: t.space.sm }}>{`Couldn't draw this: ${body.error}`}</Txt>}
        {content}
      </CodeFrame>
    </View>
  )
}
