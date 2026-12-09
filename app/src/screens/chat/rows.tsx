import { createContext, memo, useContext, useEffect, useRef, useState } from 'react'
import { Image, View, type ViewRef } from 'nitro-ui-renderer'
import { AccessibleView, RichTextView } from 'app-ggtext'
import { displayStreamingMarkdown } from '../../markdown/streaming-markdown'
import { workedFor } from '../../store/tool-summary'
import { markerArt, whenLabel, type TimeLabel } from '../../store/turn'
import { autopilotCopy, chatErrorCopy, chatErrorTone, describeCompaction, describeHook, describePlanDecision, describeSecurityBlock, dotLookFor, KEN_CRITTER, pickCritter, subAgentCritter, summarizeCritters, type PlanDecision } from '../../store/notice-copy'
import { PLAN_OUTCOME_WORD, segmentDoneMarkers, hasDoneMarker } from '../../store/plan-steps'
import { clipboard, haptic } from '../../platform'
import { elapsed } from './working'
import type { Item, ToolsItem } from '../../store/types'
import { CritterLine } from '../../ui/CritterLine'
import { useTheme } from '../../theme'
import { over, type PlayTintName } from '../../theme/tokens'
import type { PlayBubble, PlayCritter } from '../../wire/protocol'
import { dataUrlImage } from '../../ui/data-image'
import { DotFace } from '../../ui/DotFace'
import { Glyph } from '../../ui/Glyph'
import { Icon } from '../../ui/Icon'
import { Tap } from '../../ui/Tap'
import { monoRuns, toTextRuns } from '../../ui/runs'
import { Txt } from '../../ui/Txt'
import { contentKey, useRememberedToggle } from '../../ui/remembered'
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
  /** A channel (the captain's thread), not a coder's. */
  channel: boolean
  /** Open the coder session a reply came from (its Open work link). */
  onOpenCoder?: (project: string, sessionPath: string) => void
}

export const PlaySkinContext = createContext<PlaySkin | null>(null)
const usePlaySkin = () => useContext(PlaySkinContext)

/** Play's grey face, for a sender the room has no face for. */
const GREY: PlayCritter = { body: 'wide', ears: 'cat', eyes: 'normal', tint: 'grey' }

/** Inside a reply bubble, as inside yours. */
const BUBBLE_PAD_X = 14
const BUBBLE_PAD_Y = 10
/**
 * A reply that isn't plain paragraphs takes the bubble's whole width. A code block, table or math would be
 * squeezed; a list, quote or heading row is measured before its marker's room comes off, so the bubble
 * came up a line short and its last line spilled out.
 */
const WIDE_REPLY = /^\s*(```|~~~|\$\$|\|.*\|\s*$|[-*+]\s|\d+[.)]\s|>|#{1,6}\s)/m

/** An agent's reply in Play (desktop .play-own / .play-msg .assistant-text): a bubble on the wash, hugging its text. */
function ReplyBubble({ wide, children }: { wide: boolean; children: React.ReactNode }) {
  const t = useTheme()
  return (
    <View
      layout={{ alignSelf: wide ? 'stretch' : 'flex-start', maxWidth: '100%', paddingHorizontal: BUBBLE_PAD_X, paddingVertical: BUBBLE_PAD_Y }}
      style={{ background: t.c.wash, cornerRadius: t.radius.bubble }}
    >
      {children}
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
        <View layout={{ gap: 2 }}>
          <ReplyBubble wide={WIDE_REPLY.test(body)}>
            <Markdown text={body} />
          </ReplyBubble>
          {work && (
            <Tap onPress={work} label={`Open ${face.name}'s work`} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.xs, alignSelf: 'flex-start', minHeight: 36, paddingLeft: BUBBLE_PAD_X }}>
              <Icon name="window" size={14} tone="textSecondary" />
              <Txt variant="meta" tone="textSecondary">Open work</Txt>
            </Tap>
          )}
        </View>
      )}
    </View>
  )
}

/**
 * A tool block that ends its turn: the phone shows no tool calls (the working line says what's going on
 * while they run), only how the turn went and when.
 */
export function ToolsTurnEnd({ item, at }: { item: ToolsItem; at?: number }) {
  return (
    <View>
      {item.turnMs !== undefined && <Txt variant="meta" tone="textMuted">{workedFor(item.turnMs, item.tools)}</Txt>}
      {at !== undefined && <TurnFoot at={at} />}
    </View>
  )
}

// ── rows ──
function UserRow({ item, queueId, onCancelQueued }: { item: Extract<Item, { kind: 'user' }>; queueId?: string | undefined; onCancelQueued?: ((id: string) => void) | undefined }) {
  const t = useTheme()
  const skin = usePlaySkin()
  if (item.play) return <PlayFromMark play={item.play} text={item.text} skin={skin} />
  const images = !item.kenSent && !item.command && item.images?.length ? item.images : null
  const fill = skin ? t.play.tint[skin.tint] : over(t.c.wash, t.c.panel)
  const ink = skin ? t.play.onTint : t.c.text
  // Ken's "Send to GG Coder" and a /command show a short label; the full prompt went to GG.
  const label = item.kenSent ? 'Sent to GG Coder' : item.command ? item.text.split(/\s/)[0]! : null
  const ringed = item.queued || item.kenSent || item.ken
  return (
    <View layout={{ alignItems: 'flex-end', gap: t.space.xs, paddingLeft: '15%', paddingTop: t.space.lg }}>
      {images ? <Thumbs images={images.map((src) => ({ src }))} align="flex-end" /> : null}
      {item.queued && (
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 2, marginBottom: -t.space.sm, marginRight: -t.space.sm }}>
          <Txt variant="meta" tone="textDim">queued</Txt>
          {queueId !== undefined && onCancelQueued && (
            <Tap onPress={() => onCancelQueued(queueId)} label="Cancel queued message" layout={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="close" size={14} tone="textDim" />
            </Tap>
          )}
        </View>
      )}
      {(label || item.text.trim() !== '') && (
        <View
          layout={{ paddingHorizontal: t.space.md + 2, paddingVertical: t.space.sm + 2, ...(ringed ? { borderWidth: 1 } : {}) }}
          style={{ background: fill, cornerRadius: t.radius.bubble, opacity: item.queued ? 0.5 : 1, ...(ringed ? { borderColor: t.c.border } : {}) }}
        >
          {label ? (
            <Txt variant="read" color={ink} fontWeight="semibold">{label}</Txt>
          ) : (
            <RichTextView runs={toTextRuns([{ text: item.text }])} fontSize={t.type.read} lineHeightMultiple={1.55} color={ink} codeBackground="rgba(0,0,0,0)" monoFont={t.mono} />
          )}
        </View>
      )}
      {item.attachments?.length ? (
        <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.xs, justifyContent: 'flex-end' }}>
          {item.attachments.map((a, i) => (
            <AccessibleView key={i} isElement label={`Attached ${a.name}`} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.xs, height: 26, paddingHorizontal: t.space.sm, borderWidth: 1 }} style={{ cornerRadius: t.radius.pill, borderColor: t.c.border }}>
              <Icon name={a.kind === 'video' ? 'play' : 'file'} size={14} tone="textDim" />
              <Txt variant="meta" tone="text" numberOfLines={1}>{a.name}</Txt>
            </AccessibleView>
          ))}
        </View>
      ) : null}
    </View>
  )
}

/** A reply, shown whole: the chat withholds it while it is being written (store/turn.ts withheldReplies). */
function AssistantRow({ item, turn }: { item: Extract<Item, { kind: 'assistant' }>; turn?: TurnEnd }) {
  // Still marked live here means the run was cut off: its unfinished end is made safe to show.
  const text = item.live === true ? displayStreamingMarkdown(item.text) : item.text
  const skin = usePlaySkin()
  // `[DONE:n]` markers read as "Step n completed" rows between the reply's text.
  const reply = hasDoneMarker(text) ? (
    <View>
      {segmentDoneMarkers(text).map((seg, i) => (seg.kind === 'done' ? <StepDone key={i} n={seg.stepNum} /> : <Markdown key={i} text={seg.text} />))}
    </View>
  ) : (
    <Markdown text={text} />
  )
  const foot = turn && (turn.worked !== undefined || turn.at !== undefined) ? <TurnFoot worked={turn.worked} at={turn.at} /> : null
  // In Play an agent speaks in plain bubbles, like a DM. No face beside them: its face shows only while it works.
  if (skin)
    return (
      <View layout={{ gap: 2 }}>
        <ReplyBubble wide={WIDE_REPLY.test(text)}>{reply}</ReplyBubble>
        {foot && <View layout={{ paddingLeft: BUBBLE_PAD_X }}>{foot}</View>}
      </View>
    )
  // One shape with or without the foot: a turn ending mustn't remount the reply.
  return (
    <View>
      {reply}
      {foot}
    </View>
  )
}

/** Output lines a folded shell card shows (desktop SHELL_PREVIEW_LINES): the newest ones. */
const SHELL_PREVIEW_LINES = 12
const STDERR = /[\uE000\uE001]/g

/** A `!` command you ran (desktop ShellRun): "$ cmd" head, its output folded to the last lines, then how it ended. */
function ShellRow({ item }: { item: Extract<Item, { kind: 'shell' }> }) {
  const t = useTheme()
  const [all, setAll] = useRememberedToggle(`shell:${item.runId}`, false)
  const [copied, setCopied] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const running = item.status === 'running'
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [running])
  // Error output comes wrapped in private-use marks (the sidecar's shell-runs.ts); the phone shows it plain.
  const text = item.output.replace(STDERR, '').replace(/\n$/, '')
  const lines = text ? text.split('\n') : []
  const folded = lines.length > SHELL_PREVIEW_LINES && !all
  const shown = folded ? lines.slice(-SHELL_PREVIEW_LINES).join('\n') : text
  const exit =
    item.status === 'failed' || item.error
      ? { text: `Couldn't run: ${item.error ?? 'unknown error'}`, tone: 'bright' as const }
      : item.cancelled
        ? { text: 'Stopped', tone: 'textMuted' as const }
        : item.exitCode === 0
          ? { text: 'exit 0', tone: 'textSecondary' as const }
          : { text: `exit ${item.exitCode ?? '?'}`, tone: 'bright' as const }
  const copy = () => {
    clipboard.set(text)
    haptic('light')
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <AccessibleView label={`Command: ${item.command}`} layout={{ borderWidth: 1, overflow: 'hidden' }} style={{ background: t.c.washSoft, cornerRadius: t.radius.control, borderColor: t.c.hairline }}>
      <View layout={{ paddingHorizontal: t.space.md, paddingVertical: t.space.sm }}>
        <RichTextView
          runs={monoRuns([{ text: '$ ', color: t.c.textDim }, { text: item.command, color: t.c.text }])}
          fontSize={t.type.body}
          lineHeightMultiple={1.35}
          monoFont={t.mono}
          codeBackground="rgba(0,0,0,0)"
        />
      </View>
      {(shown || running) && <View layout={{ height: 1 }} style={{ background: t.c.hairline }} />}
      {(shown || running) && (
        <View layout={{ paddingHorizontal: t.space.md, paddingVertical: 10 }}>
          {shown ? (
            <RichTextView runs={monoRuns([{ text: shown, color: t.c.textSecondary }])} fontSize={t.type.code} lineHeightMultiple={1.5} monoFont={t.mono} codeBackground="rgba(0,0,0,0)" />
          ) : (
            <Txt variant="meta" tone="textMuted">Waiting for output…</Txt>
          )}
        </View>
      )}
      {lines.length > SHELL_PREVIEW_LINES && (
        <Tap onPress={() => setAll(!all)} label={all ? 'Show less' : `Show all ${lines.length} lines`} expanded={all} layout={{ paddingHorizontal: t.space.md, minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}>
          <Txt variant="meta" tone="textSecondary">{all ? 'Show less' : `Show all ${lines.length.toLocaleString()} lines`}</Txt>
        </Tap>
      )}
      <View layout={{ height: 1 }} style={{ background: t.c.hairline }} />
      <View layout={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: t.space.md, paddingLeft: t.space.md, paddingRight: t.space.xs, minHeight: 44 }}>
        {running ? (
          <>
            <Txt variant="meta" tone="textMuted" fontWeight="semibold">Running</Txt>
            <Txt variant="meta" tone="textMuted">{elapsed(item.startedAt !== undefined ? now - item.startedAt : 0)}</Txt>
          </>
        ) : (
          <Txt variant="meta" tone={exit.tone} fontWeight="semibold">{exit.text}</Txt>
        )}
        {!running && item.durationMs !== undefined && item.status !== 'failed' && (
          <Txt variant="meta" tone="textMuted">{item.durationMs < 10_000 ? `${(item.durationMs / 1000).toFixed(1)}s` : elapsed(item.durationMs)}</Txt>
        )}
        <View layout={{ flex: 1 }} />
        {!running && text ? (
          <Tap onPress={copy} label={copied ? 'Copied' : 'Copy output'} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.xs, minHeight: 44, minWidth: 44, paddingHorizontal: t.space.sm, justifyContent: 'center' }}>
            <Icon name={copied ? 'check' : 'copy'} size={14} tone="textSecondary" />
            <Txt variant="meta" tone="textSecondary">{copied ? 'Copied' : 'Copy'}</Txt>
          </Tap>
        ) : null}
      </View>
    </AccessibleView>
  )
}

/** A `[DONE:n]` marker as its row: "✓ Step 2 completed" (desktop plan-step-done). */
function StepDone({ n }: { n: number }) {
  const t = useTheme()
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, paddingVertical: t.space.xs }}>
      <Icon name="tick" size={16} tone="textSecondary" />
      <Txt variant="body" tone="textSecondary" lineHeight={Math.round(13 * 1.6)}>{`Step ${n} completed`}</Txt>
    </View>
  )
}

/** Ken's byline: his critter and name above his words (desktop KenByline). */
function KenByline() {
  const t = useTheme()
  const look = dotLookFor(KEN_CRITTER)
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
      <DotFace critter={look} size={18} />
      <Txt variant="body" tone="bright" fontWeight="medium">Ken</Txt>
    </View>
  )
}

/** A chat error (desktop ChatErrorNotice): the headline in its tone, what to do, and the report behind Details. */
function ErrorRow({ item, active }: { item: Extract<Item, { kind: 'error' }>; active: boolean }) {
  const t = useTheme()
  const [open, setOpen] = useRememberedToggle(contentKey('error', JSON.stringify(item)), false)
  const tone = chatErrorTone(item, active)
  const copy = chatErrorCopy(item, active)
  const detail = [item.message, item.text].filter(Boolean).join('\n\n')
  return (
    <View layout={{ paddingTop: 6, paddingBottom: t.space.md }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 10 }}>
        <Txt variant="read" tone={tone === 'history' ? 'textSecondary' : tone} fontWeight={tone === 'history' ? 'medium' : 'semibold'} layout={{ flexShrink: 1 }}>{copy.headline}</Txt>
        {detail ? (
          <Tap onPress={() => setOpen(!open)} label={open ? 'Hide error details' : 'Show error details'} expanded={open} layout={{ minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: t.space.xs }}>
            <Txt variant="meta" tone="textSecondary">Details</Txt>
          </Tap>
        ) : null}
      </View>
      <Txt variant="body" tone="textMuted">{copy.guidance}</Txt>
      {open && detail ? (
        <View layout={{ marginTop: t.space.sm, padding: t.space.md }} style={{ background: t.c.washSoft, cornerRadius: t.radius.inline }}>
          <RichTextView runs={monoRuns([{ text: detail, color: t.c.textSecondary }])} fontSize={t.type.caption} lineHeightMultiple={1.5} monoFont={t.mono} codeBackground="rgba(0,0,0,0)" selectable />
        </View>
      ) : null}
    </View>
  )
}

/** Facts about the rest of the transcript a row needs (desktop TranscriptRow props). */
export interface RowExtra {
  /** This is the latest error, not retired by a newer message of yours. */
  errorActive?: boolean
  /** What you did with this plan, once decided. */
  planOutcome?: PlanDecision
  /** The queue entry behind a queued bubble: its × cancels it. */
  queueId?: string
}

/** One transcript row. Question cards and PR cards render through `slots` (they act). */
export const ItemRow = memo(function ItemRow({ item, turn, extra, slots }: { item: Item; turn?: TurnEnd; extra?: RowExtra; slots: { ask: (item: Extract<Item, { kind: 'ask' }>) => React.ReactNode; pr: (item: Extract<Item, { kind: 'pr_card' }>) => React.ReactNode; cancelQueued?: (id: string) => void } }) {
  const t = useTheme()
  switch (item.kind) {
    case 'user':
      return <UserRow item={item} queueId={extra?.queueId} onCancelQueued={slots.cancelQueued} />
    case 'assistant':
      return <AssistantRow item={item} {...(turn ? { turn } : {})} />
    case 'ken':
      return (
        <View layout={{ gap: t.space.sm }}>
          <KenByline />
          <Markdown text={item.text} />
        </View>
      )
    case 'info':
      return <Txt variant="meta" tone="textDim">{item.text}</Txt>
    case 'tools':
      return <ToolsTurnEnd item={item} {...(turn?.at !== undefined ? { at: turn.at } : {})} />
    case 'error':
      return <ErrorRow item={item} active={extra?.errorActive ?? false} />
    case 'security':
      return <CritterLine critter={pickCritter(undefined, `security:${item.id}`, new Set())} tone="failed" text={describeSecurityBlock(item.rule, item.target, item.count)} />
    case 'hook': {
      const key = `hook-${item.id}`
      return <CritterLine critter={pickCritter(undefined, key, new Set())} tone="working" text={describeHook(item.hook, key, item.verificationReason)} />
    }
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
      return (
        <View layout={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <Glyph status="run" size={12} />
          <Txt variant="meta" tone="textMuted" numberOfLines={2} layout={{ flex: 1 }}>{`Generating an image: ${item.prompt}`}</Txt>
        </View>
      )
    case 'plan':
      return (
        <View layout={{ gap: t.space.sm, paddingVertical: t.space.xs }}>
          <Txt variant="title" tone="bright" mono>{extra?.planOutcome ? PLAN_OUTCOME_WORD[extra.planOutcome] : 'PLAN MODE'}</Txt>
          {item.reason ? <Txt variant="body" tone="textSecondary" lineHeight={21}>{item.reason}</Txt> : null}
        </View>
      )
    case 'plan_decision': {
      const decision = item.decision === 'revise' ? 'feedback' : item.decision
      return <CritterLine critter={pickCritter(undefined, `plan:${item.id}`, new Set())} tone={decision === 'rejected' ? 'stopped' : 'working'} text={describePlanDecision(decision, String(item.id))} />
    }
    case 'ask':
      return <>{slots.ask(item)}</>
    case 'shell':
      return <ShellRow item={item} />
    case 'pr_card':
      return <>{slots.pr(item)}</>
    case 'task':
      return (
        <RichTextView
          runs={toTextRuns([{ text: 'Task: ', color: t.c.textMuted }, { text: item.title, bold: true, color: t.c.text }])}
          fontSize={t.type.body}
          lineHeightMultiple={t.type.readLeading}
          color={t.c.text}
        />
      )
    case 'subagent_group': {
      if (item.agents.length === 0) return null
      const summary = summarizeCritters(item.agents, item.aborted ?? false)
      return <CritterLine critter={subAgentCritter(item.agents)} tone={summary.tone} text={summary.text} />
    }
    case 'compaction': {
      const key = `compaction-${item.id}`
      return <CritterLine critter={pickCritter(undefined, key, new Set())} tone={item.status === 'running' ? 'working' : 'done'} text={describeCompaction(item.status, key, item.originalCount, item.newCount)} />
    }
    case 'autopilot':
      return (
        <View layout={{ gap: t.space.sm }}>
          <KenByline />
          <Markdown text={autopilotCopy(item.phase, item.id, item.reason, item.body)} />
        </View>
      )
  }
})

/** How a turn closes, under its final row: "Worked for 12s · …", then its time. */
export interface TurnEnd {
  worked?: string | undefined
  at?: number | undefined
}

/** The turn's "Worked for …" and its time ("9:41 AM"); the desktop shows the time on hover, the phone always. */
/**
 * The turn's lane (desktop --turn-lane): the working line's slot under the chat and a finished turn's
 * time are the same height, so one can take the other's place without moving the chat.
 */
export const TURN_LANE = 28

function TurnFoot({ worked, at }: TurnEnd) {
  const t = useTheme()
  return (
    <View>
      {worked !== undefined && <Txt variant="meta" tone="textMuted" layout={{ paddingTop: t.space.sm }}>{worked}</Txt>}
      {at !== undefined && (
        <View layout={{ height: TURN_LANE, justifyContent: 'center' }}>
          <Txt variant="caption" tone="textMuted" fontWeight="medium">{whenLabel(at, Date.now())}</Txt>
        </View>
      )}
    </View>
  )
}

/** Cascadia's advance, in em, at GGText's code size (runs draw at 0.92 of the font size). */
const ADVANCE = (1200 / 2048) * 0.92

/** A quiet marker above your message after a pause: the words centred on a thin rule (desktop TimeMarker, settled). */
export function TimeMarker({ label }: { label: TimeLabel }) {
  const t = useTheme()
  const host = useRef<ViewRef>(null)
  const [room, setRoom] = useState(0)
  useEffect(() => {
    const id = setTimeout(() => setRoom(host.current?.getFrame().width ?? 0), 0)
    return () => clearTimeout(id)
  }, [])
  const size = t.type.meta
  const art = room > 0 ? markerArt(room / (size * ADVANCE), label) : null
  return (
    <AccessibleView isElement label={label.long} layout={{ paddingVertical: t.space.xs, paddingHorizontal: t.space.gutter }}>
      <View ref={host} layout={{ minHeight: Math.round(size * 1.45) }}>
        {art && (
          <RichTextView
            runs={monoRuns([
              { text: art.left, color: t.c.textDim },
              { text: art.text, color: t.c.textMuted },
              { text: art.right, color: t.c.textDim },
            ])}
            fontSize={size}
            lineHeightMultiple={1.45}
            monoFont={t.mono}
            codeBackground="rgba(0,0,0,0)"
          />
        )}
      </View>
    </AccessibleView>
  )
}
