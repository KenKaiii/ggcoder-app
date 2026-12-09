import { createContext, memo, useContext, useEffect, useState } from 'react'
import { Image, ScrollView, ScrollViewContent, View } from 'nitro-ui-renderer'
import { AccessibleView, RichTextView } from 'app-ggtext'
import { heatSpans } from '../../markdown/heat'
import { useReducedMotion } from '../../store/prefs'
import { summarizeTools, toolKind, toolTarget, toolVerb, workedFor } from '../../store/tool-summary'
import type { Item, SubAgentLine, ToolRow, ToolsItem } from '../../store/types'
import { useTheme } from '../../theme'
import { over, type PlayTintName } from '../../theme/tokens'
import type { PlayBubble, PlayCritter } from '../../wire/protocol'
import { dataUrlImage } from '../../ui/data-image'
import { DotFace } from '../../ui/DotFace'
import { Glyph } from '../../ui/Glyph'
import { Icon } from '../../ui/Icon'
import { Tap } from '../../ui/Tap'
import { monoRuns, toTextRuns } from '../../ui/runs'
import { Button } from '../../ui/Button'
import { Txt } from '../../ui/Txt'
import { contentKey, rememberChoice, rememberedChoice, useRememberedToggle } from '../../ui/remembered'
import { Markdown } from './Markdown'
import { ProofCard, VideoCard } from './ProofCard'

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

// ── Play's skin (gg-app/src/play-skin.ts) ──

/** Who a Play message is from: the face and name its row wears. */
export interface PlayFace {
  name: string
  critter: PlayCritter
}

/** Set while the chat shows a Play thread: your bubbles take its agent's tint, and its replies its face. */
export interface PlaySkin {
  /** The tint of the agent this thread talks to: your bubbles take it. */
  tint: PlayTintName
  agent: PlayFace
  /** Every face in the room by name, for messages delivered from someone else. */
  faces: Readonly<Record<string, PlayCritter>>
  /** A channel: many speakers, so the captain's replies wear its face and name too. */
  channel: boolean
  /** Open the coder session a reply came from (its Open work link). */
  onOpenCoder?: (project: string, sessionPath: string) => void
  /** Replies continuing the run of the row above: no face or name again. */
  continues: ReadonlySet<number>
}

export const PlaySkinContext = createContext<PlaySkin | null>(null)
const usePlaySkin = () => useContext(PlaySkinContext)

/** Play's grey face, for a sender the room has no face for. */
const GREY: PlayCritter = { body: 'wide', ears: 'cat', eyes: 'normal', tint: 'grey' }

/** Assistant rows that continue the row above (same author, nothing between): play-skin.ts playRunIds. */
export function playRunIds(items: readonly Item[]): Set<number> {
  const out = new Set<number>()
  for (let i = 1; i < items.length; i++) if (items[i]!.kind === 'assistant' && items[i - 1]!.kind === 'assistant') out.add(items[i]!.id)
  return out
}

/** An agent's row in a Play thread: its face beside the body, its name above (unless it continues a run). */
function PlayAgentRow({ face, continues, children, foot }: { face: PlayFace; continues: boolean; children: React.ReactNode; foot?: React.ReactNode }) {
  const t = useTheme()
  return (
    <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'flex-start' }}>
      <View layout={{ width: 28 }}>{continues ? null : <DotFace critter={face.critter} size={28} />}</View>
      <View layout={{ flex: 1, gap: 2 }}>
        {!continues && <Txt variant="meta" color={t.play.tint[face.critter.tint]} fontWeight="semibold" numberOfLines={1}>{face.name}</Txt>}
        {children}
        {foot}
      </View>
    </View>
  )
}

/** The "Reply from app:" line the captain's prompt carries: the mark says it instead. */
const REPLY_PREFIX = /^Reply from [^\n]*:[ \t]*\n+/

/** A message someone else sent into this thread (a job, a notice, a coder's reply): "Message from [face] Pip ›", closed until opened. */
function PlayFromMark({ play, text, skin }: { play: PlayBubble; text: string; skin: PlaySkin | null }) {
  const t = useTheme()
  const [open, setOpen] = useRememberedToggle(contentKey(`play-${play.kind === 'reply' ? 'reply' : 'message'}:${play.from}`, text), false)
  const face: PlayFace = { name: play.from, critter: skin?.faces[play.from] ?? GREY }
  const body = play.kind === 'reply' ? text.replace(REPLY_PREFIX, '') : (play.title ?? text)
  const openCoder = skin?.onOpenCoder
  const work = play.kind === 'reply' && play.project && play.sessionPath && openCoder ? () => openCoder(play.project!, play.sessionPath!) : null
  const what = play.kind === 'reply' ? 'Reply from' : 'Message from'
  return (
    <View layout={{ gap: t.space.xs }}>
      <Tap onPress={() => setOpen(!open)} label={`${what} ${face.name}`} hint={open ? 'Hides it' : 'Shows it'} expanded={open} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.xs, minHeight: 32 }}>
        <Txt variant="caption" tone="textDim">{what}</Txt>
        <DotFace critter={face.critter} size={16} />
        <Txt variant="caption" tone="textSecondary" fontWeight="semibold" numberOfLines={1} layout={{ flexShrink: 1 }}>{face.name}</Txt>
        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={14} tone="textDim" />
      </Tap>
      {open && (
        <PlayAgentRow
          face={face}
          continues={false}
          foot={
            work ? (
              <Tap onPress={work} label={`Open ${face.name}'s work`} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.xs, alignSelf: 'flex-start', minHeight: 36 }}>
                <Icon name="window" size={14} tone="textSecondary" />
                <Txt variant="meta" tone="textSecondary">Open work</Txt>
              </Tap>
            ) : undefined
          }
        >
          <Markdown text={body} />
        </PlayAgentRow>
      )}
    </View>
  )
}

// ── tool blocks (gg-app/src/ToolActivity.tsx) ──

/** Output lines a row shows before "Show all N lines". */
export const TOOL_OUTPUT_PREVIEW_LINES = 12

/** What a call ran and gave back (desktop ToolOutput): the command, then its output's head until asked. */
function ToolOutput({ row }: { row: ToolRow }) {
  const t = useTheme()
  const [all, setAll] = useState(false)
  const call = toolKind(row.name) === 'command' && typeof row.args.command === 'string' ? `$ ${row.args.command}` : null
  const result = row.result?.replace(/\s+$/, '') ?? ''
  const lines = result ? result.split('\n') : []
  const capped = !all && lines.length > TOOL_OUTPUT_PREVIEW_LINES
  const shown = capped ? lines.slice(0, TOOL_OUTPUT_PREVIEW_LINES).join('\n') : result
  const text = [call, row.status === 'running' ? null : shown].filter(Boolean).join('\n')
  return (
    <View layout={{ gap: t.space.xs, marginLeft: t.space.xl }}>
      {text ? (
        <ScrollView showsHorizontalScrollIndicator={false} layout={{ flex: 0 }} style={{ background: over(t.c.codeBg, t.c.glass), cornerRadius: t.radius.control }}>
          <ScrollViewContent layout={{ flexDirection: 'row', padding: t.space.md }}>
            <RichTextView
              runs={monoRuns([...(call ? [{ text: call + (row.status !== 'running' && shown ? '\n' : ''), color: t.c.textSecondary }] : []), ...(row.status !== 'running' && shown ? [{ text: shown, color: row.isError ? t.c.error : t.c.textDim }] : [])])}
              fontSize={t.type.caption + 1}
              lineHeightMultiple={1.35}
              monoFont={t.mono}
              codeBackground="rgba(0,0,0,0)"
            />
          </ScrollViewContent>
        </ScrollView>
      ) : null}
      {row.status === 'running' ? <Txt variant="caption" tone="textDim">Still running…</Txt> : !result ? <Txt variant="caption" tone="textDim">No output</Txt> : null}
      {capped && <Button label={`Show all ${lines.length} lines`} kind="text" onPress={() => setAll(true)} layout={{ alignSelf: 'flex-start' }} />}
    </View>
  )
}

/** One call in an open block: its verb and target; tapping it shows what it ran and gave back. */
function ToolRowView({ row }: { row: ToolRow }) {
  const t = useTheme()
  const [open, setOpen] = useRememberedToggle(`tool-row:${row.toolCallId}`, false)
  const target = toolTarget(row.name, row.args)
  const state = row.status === 'running' ? 'running' : row.isError ? 'failed' : 'done'
  return (
    <View layout={{ gap: t.space.xs }}>
      <Tap
        onPress={() => setOpen(!open)}
        label={`${toolVerb(row.name)}${target ? ` ${target}` : ''}${state === 'failed' ? ', failed' : state === 'running' ? ', running' : ''}`}
        hint={open ? 'Hides its output' : 'Shows its output'}
        expanded={open}
        layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'center', paddingLeft: t.space.xs, minHeight: 32 }}
      >
        <Glyph status={state === 'running' ? 'run' : state === 'failed' ? 'bad' : 'ok'} size={14} />
        <Txt variant="caption" tone="textSecondary">{toolVerb(row.name)}</Txt>
        {target ? <Txt variant="caption" tone="textDim" mono numberOfLines={1} layout={{ flex: 1 }}>{target}</Txt> : <View layout={{ flex: 1 }} />}
        {state === 'failed' && <Txt variant="caption" tone="error">failed</Txt>}
      </Tap>
      {open && <ToolOutput row={row} />}
    </View>
  )
}

/** A run of tool calls: a one-line summary that opens onto each call. Live, only the newest is open. */
export function ToolBlock({ item, latest }: { item: ToolsItem; latest: boolean }) {
  const t = useTheme()
  // A block's open/fold choice, by its first call: it outlives the row being recycled.
  const key = `tools:${item.tools[0]?.toolCallId || `block-${item.id}`}`
  const [choice, setChoiceState] = useState<boolean | undefined>(() => rememberedChoice(key))
  const setChoice = (next: boolean) => {
    rememberChoice(key, next)
    setChoiceState(next)
  }
  const live = item.endedAt === undefined
  const open = choice ?? (live && latest)
  const running = item.tools.some((r) => r.status === 'running')
  const summary = !live && item.turnMs !== undefined ? workedFor(item.turnMs, item.tools) : summarizeTools(item.tools)
  return (
    <View layout={{ gap: t.space.xs }}>
      <Tap onPress={() => setChoice(!open)} label={summary} expanded={open} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, minHeight: 32 }}>
        {live && running ? <Glyph status="run" /> : <View layout={{ width: 16, alignItems: 'center' }}><Icon name={open ? 'chevronDown' : 'chevronRight'} size={14} tone="textDim" /></View>}
        <Txt variant="meta" tone="textSecondary" numberOfLines={1} layout={{ flex: 1 }}>{summary}</Txt>
      </Tap>
      {open && item.tools.map((r) => <ToolRowView key={r.toolCallId} row={r} />)}
    </View>
  )
}

// ── rows ──
function UserRow({ item }: { item: Extract<Item, { kind: 'user' }> }) {
  const t = useTheme()
  const skin = usePlaySkin()
  if (item.play) return <PlayFromMark play={item.play} text={item.text} skin={skin} />
  const text = item.command ? item.text.split(/\s/)[0]! : item.text
  return (
    <View layout={{ alignItems: 'flex-end', gap: t.space.xs, paddingLeft: '15%' }}>
      {item.images?.length ? <Thumbs images={item.images.map((src) => ({ src }))} align="flex-end" /> : null}
      {text.trim() !== '' && (
        <View
          layout={{ paddingHorizontal: t.space.md + 2, paddingVertical: t.space.sm + 2 }}
          style={{ background: skin ? t.play.tint[skin.tint] : over(t.c.wash, t.c.glass), cornerRadius: t.radius.bubble, opacity: item.queued ? 0.6 : 1 }}
        >
          <RichTextView
            runs={toTextRuns([{ text, ...(item.command ? { code: true } : {}) }])}
            fontSize={t.type.read}
            lineHeightMultiple={t.type.readLeading}
            color={skin ? t.play.onTint : t.c.text}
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
  const skin = usePlaySkin()
  const reply = <Markdown text={item.text} heat={spans} />
  // In a channel the captain is one speaker of several: its face and name, like a member's.
  if (skin?.channel) return <PlayAgentRow face={skin.agent} continues={skin.continues.has(item.id)}>{reply}</PlayAgentRow>
  return reply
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
    case 'tools':
      return <ToolBlock item={item} latest={false} />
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
    case 'videos':
      return (
        <View layout={{ gap: t.space.sm }}>
          {item.videos.map((v) => (
            <VideoCard key={v.path} video={v} />
          ))}
        </View>
      )
    case 'proof':
      return <ProofCard proof={item.proof} />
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
