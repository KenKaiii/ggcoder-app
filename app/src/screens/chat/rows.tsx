import { memo, useEffect, useState } from 'react'
import { Image, ScrollView, ScrollViewContent, View } from 'nitro-ui-renderer'
import { ImageLoader } from 'nitro-ui-renderer/hybrids'
import { AccessibleView, RichTextView } from 'app-ggtext'
import { heatSpans } from '../../markdown/heat'
import { useReducedMotion } from '../../store/prefs'
import type { Item, SubAgentLine } from '../../store/types'
import { useTheme } from '../../theme'
import { over } from '../../theme/tokens'
import { fromBase64 } from '../../wire/bytes'
import { Glyph } from '../../ui/Glyph'
import { monoRuns, toTextRuns } from '../../ui/runs'
import { Txt } from '../../ui/Txt'
import { Markdown } from './Markdown'

// ── images from data URLs ──
const loaders = new Map<string, ImageLoader>()
export function dataUrlImage(src: string): ImageLoader | null {
  const cached = loaders.get(src)
  if (cached) return cached
  const m = /^data:[^;]+;base64,(.+)$/.exec(src)
  if (!m) return null
  const loader = new ImageLoader(async () => {
    const bytes = fromBase64(m[1]!)
    if (!bytes) throw new Error('This image is damaged.')
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  })
  if (loaders.size > 64) loaders.delete(loaders.keys().next().value!)
  loaders.set(src, loader)
  return loader
}

function Thumbs({ images, align = 'flex-start' }: { images: { src: string; path?: string }[]; align?: 'flex-start' | 'flex-end' }) {
  const t = useTheme()
  return (
    <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm, justifyContent: align }}>
      {images.map((img, i) => {
        const loader = dataUrlImage(img.src)
        if (!loader) return null
        return (
          <AccessibleView key={i} isElement role="image" label={img.path ? `Image ${img.path.split('/').pop()}` : 'Image'}>
            <Image image={loader} resizeMode="cover" layout={{ width: 132, height: 132 }} style={{ cornerRadius: t.radius.control }} />
          </AccessibleView>
        )
      })}
    </View>
  )
}

// ── rows ──
function UserRow({ item }: { item: Extract<Item, { kind: 'user' }> }) {
  const t = useTheme()
  const text = item.command ? item.text.split(/\s/)[0]! : item.text
  return (
    <View layout={{ alignItems: 'flex-end', gap: t.space.xs, paddingLeft: '15%' }}>
      {item.images?.length ? <Thumbs images={item.images.map((src) => ({ src }))} align="flex-end" /> : null}
      {text.trim() !== '' && (
        <View
          layout={{ paddingHorizontal: t.space.md + 2, paddingVertical: t.space.sm + 2 }}
          style={{ background: over(t.c.wash, t.c.glass), cornerRadius: t.radius.bubble, opacity: item.queued ? 0.6 : 1 }}
        >
          <RichTextView
            runs={toTextRuns([{ text, ...(item.command ? { code: true } : {}) }])}
            fontSize={t.type.read}
            lineHeightMultiple={t.type.readLeading}
            color={t.c.text}
            codeBackground="rgba(0,0,0,0)"
            monoFont={t.mono}
          />
        </View>
      )}
      {item.attachments?.map((a, i) => (
        <Txt key={i} variant="caption" tone="textDim">{a.name}</Txt>
      ))}
      {item.queued && <Txt variant="caption" tone="textDim">Queued until the agent is ready</Txt>}
    </View>
  )
}

/** The live reply re-renders while its newest words cool. */
function AssistantRow({ item }: { item: Extract<Item, { kind: 'assistant' }> }) {
  const t = useTheme()
  const reduced = useReducedMotion()
  const [now, setNow] = useState(() => Date.now())
  const spans = item.live && !reduced ? heatSpans(item.marks, item.text.length, now, t.motion.heatMs) : []
  const warm = spans.length > 0
  useEffect(() => {
    if (!warm) return
    const timer = setInterval(() => setNow(Date.now()), 150)
    return () => clearInterval(timer)
  }, [warm, item.text.length])
  return <Markdown text={item.text} heat={spans} />
}

function Line({ status, text, tone = 'textDim' }: { status?: Parameters<typeof Glyph>[0]['status']; text: string; tone?: 'textDim' | 'textSecondary' | 'error' | 'text' }) {
  const t = useTheme()
  return (
    <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'flex-start' }}>
      <View layout={{ paddingTop: 3 }}>
        <Glyph status={status ?? 'idle'} />
      </View>
      <Txt variant="meta" tone={tone} layout={{ flex: 1 }}>{text}</Txt>
    </View>
  )
}

const HOOK_TEXT: Record<string, string> = {
  ideal: 'A critter is reviewing the answer before you see it',
  verification: 'A critter is checking the work before it’s called done',
  loop_break: 'A critter broke a loop and pointed the agent another way',
  regrounding: 'A critter reminded the agent what you asked for',
}

function SubAgents({ agents, aborted }: { agents: SubAgentLine[]; aborted?: boolean }) {
  const t = useTheme()
  return (
    <View layout={{ gap: t.space.xs }}>
      {agents.map((a) => (
        <View key={a.toolCallId} layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'flex-start' }}>
          <View layout={{ paddingTop: 3 }}>
            <Glyph status={a.status === 'running' ? 'run' : a.status === 'error' ? (aborted ? 'stop' : 'bad') : 'ok'} />
          </View>
          <View layout={{ flex: 1 }}>
            <Txt variant="meta" tone="textSecondary">{`${a.agentName ?? 'Helper'} · ${a.toolUseCount} tool${a.toolUseCount === 1 ? '' : 's'}${a.durationMs ? ` · ${Math.round(a.durationMs / 1000)}s` : ''}`}</Txt>
            {a.status === 'running' && a.activities.length > 0 && (
              <Txt variant="caption" tone="textDim" numberOfLines={1}>{a.activities[a.activities.length - 1]!}</Txt>
            )}
          </View>
        </View>
      ))}
    </View>
  )
}

function ShellRow({ item }: { item: Extract<Item, { kind: 'shell' }> }) {
  const t = useTheme()
  const status = item.status === 'running' ? 'run' : item.status === 'failed' || (item.exitCode ?? 0) !== 0 ? 'bad' : item.cancelled ? 'stop' : 'ok'
  const tail = item.output.split('\n').slice(-40).join('\n').trimEnd()
  return (
    <View layout={{ gap: t.space.xs }}>
      <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center' }}>
        <Glyph status={status} />
        <Txt variant="meta" tone="text" mono numberOfLines={2} layout={{ flex: 1 }}>{`! ${item.command}`}</Txt>
        {item.exitCode !== undefined && item.exitCode !== null && <Txt variant="caption" tone="textDim">{`exit ${item.exitCode}`}</Txt>}
      </View>
      {(tail || item.error) && (
        <ScrollView showsHorizontalScrollIndicator={false} layout={{ flex: 0 }} style={{ background: over(t.c.codeBg, t.c.glass), cornerRadius: t.radius.control }}>
          <ScrollViewContent layout={{ flexDirection: 'row', padding: t.space.md }}>
            <RichTextView runs={monoRuns([{ text: tail || item.error || '', color: item.error ? t.c.error : t.c.textSecondary }])} fontSize={t.type.caption + 1} lineHeightMultiple={1.35} monoFont={t.mono} codeBackground="rgba(0,0,0,0)" />
          </ScrollViewContent>
        </ScrollView>
      )}
    </View>
  )
}

/** One transcript row. Question cards and PR cards render through `slots` (they act). */
export const ItemRow = memo(function ItemRow({ item, slots }: { item: Item; slots: { ask: (item: Extract<Item, { kind: 'ask' }>) => React.ReactNode; pr: (item: Extract<Item, { kind: 'pr_card' }>) => React.ReactNode } }) {
  const t = useTheme()
  switch (item.kind) {
    case 'user':
      return <UserRow item={item} />
    case 'assistant':
      return <AssistantRow item={item} />
    case 'ken':
      return (
        <View layout={{ gap: t.space.xs }}>
          <Txt variant="caption" tone="textDim">Ken</Txt>
          <Markdown text={item.text} />
        </View>
      )
    case 'info':
      return <Line text={item.text} />
    case 'error':
      return (
        <View layout={{ gap: 2 }}>
          <Line status="bad" text={item.headline ?? item.text ?? 'Something went wrong.'} tone="error" />
          {item.message && <Txt variant="caption" tone="textDim" layout={{ paddingLeft: 24 }}>{item.message}</Txt>}
          {item.guidance && <Txt variant="meta" tone="textSecondary" layout={{ paddingLeft: 24 }}>{item.guidance}</Txt>}
        </View>
      )
    case 'security':
      return <Line status="stop" text={`A safety guard stopped this: ${item.rule}${item.target ? ` on ${item.target}` : ''}`} tone="textSecondary" />
    case 'hook':
      return <Line status="run" text={HOOK_TEXT[item.hook] ?? 'A critter stepped in'} />
    case 'images':
      return <Thumbs images={item.images} />
    case 'generating_image':
      return <Line status="run" text={`Generating an image: ${item.prompt}`} />
    case 'plan':
      return (
        <View layout={{ gap: t.space.xs, paddingVertical: t.space.xs }}>
          <Txt variant="meta" tone="bright" fontWeight="semibold">Plan mode</Txt>
          {item.reason ? <Txt variant="meta" tone="textDim">{item.reason}</Txt> : null}
        </View>
      )
    case 'plan_decision':
      return <Line status={item.decision === 'rejected' ? 'stop' : 'ok'} text={item.decision === 'accepted' ? 'You accepted the plan.' : item.decision === 'revise' ? 'You asked for changes to the plan.' : 'You rejected the plan.'} tone="textSecondary" />
    case 'ask':
      return <>{slots.ask(item)}</>
    case 'shell':
      return <ShellRow item={item} />
    case 'pr_card':
      return <>{slots.pr(item)}</>
    case 'task':
      return <Txt variant="meta" tone="bright" fontWeight="semibold">{item.title}</Txt>
    case 'subagent_group':
      return <SubAgents agents={item.agents} {...(item.aborted ? { aborted: true } : {})} />
    case 'compaction':
      return (
        <Line
          status={item.status === 'running' ? 'run' : 'ok'}
          text={item.status === 'running' ? 'A critter is munching on old messages…' : `A critter ate ${item.originalCount ?? 'old'} messages and spat out ${item.newCount ?? 'a summary'}`}
        />
      )
    case 'autopilot': {
      const words =
        item.phase === 'done'
          ? 'Ken checked the work: all clear.'
          : item.phase === 'human'
            ? `Ken needs you${item.reason ? `: ${item.reason}` : '.'}`
            : item.phase === 'capped'
              ? 'Ken stopped after the most review rounds.'
              : item.phase === 'plan_approved'
                ? 'Ken approved the plan.'
                : 'Ken asked GG Coder for another pass.'
      return (
        <View layout={{ gap: t.space.xs }}>
          <Txt variant="caption" tone="textDim">Ken</Txt>
          <Txt variant="read" tone={item.phase === 'human' ? 'heat' : 'text'}>{words}</Txt>
          {item.body ? <Txt variant="meta" tone="textDim" numberOfLines={4}>{item.body}</Txt> : null}
        </View>
      )
    }
  }
})

/** "Today 14:02": shown when a conversation picks up after a pause (desktop TimeMarker). */
export function timeLabel(at: number, now = Date.now()): string {
  const d = new Date(at)
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  const today = new Date(now)
  const sameDay = d.toDateString() === today.toDateString()
  const yesterday = new Date(now - 86_400_000).toDateString() === d.toDateString()
  if (sameDay) return `Today ${hm}`
  if (yesterday) return `Yesterday ${hm}`
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]
  return `${d.getDate()} ${month} ${hm}`
}

export function TimeMarker({ at }: { at: number }) {
  return (
    <View layout={{ alignItems: 'center', paddingVertical: 4 }}>
      <Txt variant="caption" tone="textDim">{timeLabel(at)}</Txt>
    </View>
  )
}
