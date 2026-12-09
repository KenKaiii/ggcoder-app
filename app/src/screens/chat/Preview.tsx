import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ScrollView, ScrollViewContent, View, type ViewRef } from 'nitro-ui-renderer'
import { RichTextView, WebPageView } from 'app-ggtext'
import { chartMarkup, type ChartInks } from '../../markdown/chart/chart-svg'
import type { ChartSpec } from '../../markdown/chart/chat-chart'
import { htmlPreviewDocument } from '../../markdown/html-preview'
import type { Diagram as DiagramData } from '../../markdown/mermaid'
import { clipboard, haptic } from '../../platform'
import { useTheme, type Theme } from '../../theme'
import { over } from '../../theme/tokens'
import { IconButton } from '../../ui/Button'
import { monoRuns } from '../../ui/runs'
import { Tap } from '../../ui/Tap'
import { contentKey, useRememberedToggle } from '../../ui/remembered'
import { Txt } from '../../ui/Txt'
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
      style={{ background: over(t.c.codeBg, t.c.glass), cornerRadius: t.radius.control }}
    />
  )
}

/**
 * A fence that draws as something (desktop CodePreview): a diagram, an html page or a chart,
 * with Preview and Code tabs and Copy. A fence that can't be drawn says why and shows its code.
 */
export function Preview({ lang, source, body }: { lang: string; source: string; body: PreviewBody }) {
  const t = useTheme()
  const failed = body.kind === 'failed'
  // A diagram's Code tab stays chosen when its row comes back (desktop MermaidBlock).
  const [showCode, setShowCode] = useRememberedToggle(body.kind === 'diagram' ? contentKey('mermaid', source) : null, failed)
  const view: 'preview' | 'code' = failed || showCode ? 'code' : 'preview'
  const setView = (id: 'preview' | 'code') => setShowCode(id === 'code')
  const host = useRef<ViewRef>(null)
  const [width, setWidth] = useState(lastWidth)
  const surface = over(t.c.codeBg, t.c.glass)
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
    const base = { scheme: t.name, background: surface, text: t.c.text } as const
    if (body.kind === 'html') return htmlPreviewDocument(source, base)
    if (body.kind === 'chart' && width > 0) return htmlPreviewDocument(chartMarkup(body.spec, width - 2 * PAGE_INSET, chartInks(t)), { ...base, padding: PAGE_INSET })
    return null
  }, [body, source, width, t, surface])

  const copy = () => {
    clipboard.set(source)
    haptic('success')
  }
  const tab = (id: 'preview' | 'code', label: string) => (
    <Tap
      onPress={() => setView(id)}
      role="tab"
      selected={view === id}
      label={label}
      layout={{ paddingHorizontal: t.space.md, justifyContent: 'center', minHeight: 32 }}
      style={{ cornerRadius: t.radius.control, ...(view === id ? { background: t.c.washStrong } : {}) }}
    >
      <Txt variant="meta" tone={view === id ? 'bright' : 'textMuted'} fontWeight={view === id ? 'semibold' : 'regular'}>{label}</Txt>
    </Tap>
  )

  let content: ReactNode
  if (view === 'code') {
    content = (
      <ScrollView showsHorizontalScrollIndicator={false} layout={{ flex: 0 }}>
        <ScrollViewContent layout={{ flexDirection: 'row', paddingHorizontal: t.space.md, paddingBottom: t.space.md }}>
          <RichTextView runs={monoRuns([{ text: source || ' ', color: t.c.text }])} fontSize={t.type.meta + 1} lineHeightMultiple={1.4} monoFont={t.mono} codeBackground="rgba(0,0,0,0)" color={t.c.text} />
        </ScrollViewContent>
      </ScrollView>
    )
  } else if (body.kind === 'diagram') {
    content = (
      <View layout={{ paddingHorizontal: t.space.md, paddingBottom: t.space.md }}>
        <Diagram diagram={body.diagram} background={surface} />
      </View>
    )
  } else if (page) {
    content = <Page html={page} cacheKey={`${body.kind}:${width}:${source}`} />
  } else {
    content = <View layout={{ height: heights.get(`${body.kind}:${width}:${source}`) ?? PAGE_FIRST }} />
  }

  return (
    <View ref={host} layout={{ marginVertical: t.space.xs }} style={{ background: surface, cornerRadius: t.radius.control }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', paddingLeft: t.space.md, gap: t.space.xs, minHeight: 44 }}>
        <Txt variant="caption" tone="textDim" mono layout={{ flex: 1 }}>{lang || 'code'}</Txt>
        {!failed && tab('preview', 'Preview')}
        {!failed && tab('code', 'Code')}
        <IconButton icon="copy" label={`Copy ${lang || 'code'}`} tone="textDim" onPress={copy} />
      </View>
      {failed && (
        <Txt variant="caption" tone="textMuted" layout={{ paddingHorizontal: t.space.md, paddingBottom: t.space.sm }}>{`Couldn't draw this: ${body.error}`}</Txt>
      )}
      {content}
    </View>
  )
}
