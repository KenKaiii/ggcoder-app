// One session's state from its event stream: the same frames, and the same
// rules, as the desktop's useAgentEvents (gg-app/src/useAgentEvents.ts).
import type {
  AgentState,
  AskAnswers,
  AskUserPrompt,
  ChatError,
  HookKind,
  Item,
  LiveTool,
  QueuedMessage,
  SessionView,
  SubAgentLine,
  ToolRow,
} from './types'
import type { PlayBubble } from '../wire/protocol'
import { proofFromDetails, upsertProof, videosFromDetails } from './proof'
import { inToolBlock } from './tool-summary'

export interface SessionEvent {
  type: string
  data: unknown
}

type Data = Record<string, unknown>

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
/** Keeps memory flat on long runs: the tool strip shows the latest few. */
const LIVE_TOOL_CAP = 40
const SUBAGENT_ACTIVITY_CAP = 12
/** A tool's output kept on its row; the row shows less. */
const TOOL_RESULT_CAP = 4000

/**
 * The part of a reply between `from` and `to` (the computer's count) that this phone never got,
 * from the reply so far as `ready` had it. Only a chunk landing right where that copy ends
 * continues it; anything else is another reply, and nothing is filled.
 */
export function missedText(sofar: string, from: number, to: number): string {
  return sofar.length === to && from < to ? sofar.slice(from, to) : ''
}

/** A started tool call joins the open tool block, or starts one after text or any other row (useAgentEvents withToolStart). */
export function withToolStart(prev: Item[], row: ToolRow, id: number): Item[] {
  const last = prev[prev.length - 1]
  if (last?.kind === 'tools' && last.endedAt === undefined) {
    if (last.tools.some((t) => t.toolCallId === row.toolCallId)) return prev
    return [...prev.slice(0, -1), { ...last, tools: [...last.tools, row] }]
  }
  return [...prev, { kind: 'tools', id, tools: [row], ...(row.at !== undefined ? { startedAt: row.at } : {}) }]
}

/** A finished tool call fills in its row, wherever its block is (withToolEnd). */
export function withToolEnd(prev: Item[], toolCallId: string, isError: boolean, result: string | undefined): Item[] {
  for (let i = prev.length - 1; i >= 0; i--) {
    const it = prev[i]!
    if (it.kind !== 'tools') continue
    const index = it.tools.findIndex((t) => t.toolCallId === toolCallId)
    if (index === -1) continue
    const tools = [...it.tools]
    tools[index] = { ...tools[index]!, status: 'done', isError, ...(result !== undefined ? { result: result.slice(0, TOOL_RESULT_CAP) } : {}) }
    const next = [...prev]
    next[i] = { ...it, tools }
    return next
  }
  return prev
}

/** Close a run's tool blocks: running rows are done, and its last block carries the turn's time (withToolsClosed). */
export function withToolsClosed(prev: Item[], fromItemId: number, endedAt: number, turnMs: number): Item[] {
  let lastIndex = -1
  for (let i = prev.length - 1; i >= 0; i--) {
    const it = prev[i]!
    if (it.kind === 'tools' && it.id > fromItemId) {
      lastIndex = i
      break
    }
  }
  if (lastIndex === -1) return prev
  return prev.map((it, i) => {
    if (it.kind !== 'tools' || it.id <= fromItemId || it.endedAt !== undefined) return it
    return {
      ...it,
      endedAt,
      ...(i === lastIndex ? { turnMs } : {}),
      tools: it.tools.map((t) => (t.status === 'running' ? { ...t, status: 'done' as const } : t)),
    }
  })
}

/** The Play label a delivered prompt's frame carries, or null (useAgentEvents playBubbleOf). */
export function playBubbleOf(d: Data): PlayBubble | null {
  for (const [key, kind] of [
    ['playMessage', 'message'],
    ['playReply', 'reply'],
  ] as const) {
    const value = d[key]
    if (typeof value === 'object' && value !== null) {
      const { from, title, project, sessionPath } = value as Data
      if (typeof from === 'string' && from) {
        return {
          kind,
          from,
          ...(typeof title === 'string' && title.trim() ? { title: title.trim() } : {}),
          ...(typeof project === 'string' && project ? { project } : {}),
          ...(typeof sessionPath === 'string' && sessionPath ? { sessionPath } : {}),
        }
      }
    }
  }
  return null
}

export function isAskUserPrompt(v: unknown): v is AskUserPrompt {
  const p = v as AskUserPrompt | null
  return (
    !!p &&
    typeof p.id === 'string' &&
    Array.isArray(p.questions) &&
    p.questions.length > 0 &&
    p.questions.every((q) => q && typeof q.id === 'string' && typeof q.question === 'string' && typeof q.kind === 'string')
  )
}

export function readChatError(d: Data, scope = 'error'): ChatError {
  const prefix = scope === 'ken_error' ? 'Ken: ' : scope === 'autopilot_error' ? 'Autopilot: ' : ''
  const headline = typeof d.headline === 'string' && d.headline.trim() ? d.headline.slice(0, 1000) : undefined
  const pick = (v: unknown) => (typeof v === 'string' && v.trim() ? v.slice(0, 8000) : undefined)
  const out: ChatError = { scope }
  if (headline) out.headline = headline.startsWith(prefix) ? headline : `${prefix}${headline}`
  const message = pick(d.message)
  const guidance = pick(d.guidance)
  const text = pick(d.text)
  if (message) out.message = message
  if (guidance) out.guidance = guidance
  if (text) out.text = text
  if (typeof d.reason === 'string') out.reason = d.reason
  return out
}

export function stoppedText(source: unknown): string {
  switch (source) {
    case 'esc':
      return 'You stopped this run with Esc.'
    case 'button':
      return 'You stopped this run with the Stop button.'
    case 'goal_pause':
      return 'This run stopped when you paused the goal.'
    case 'live_preview':
      return 'You stopped this run from the live preview.'
    case 'phone':
      return 'You stopped this run from your phone.'
    default:
      return 'You stopped this run.'
  }
}

export function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ${s % 60}s`
  return `${Math.floor(m / 60)}h ${m % 60}m`
}

export function formatTokens(n: number): string {
  if (n < 1000) return String(n)
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k`
  return `${(n / 1_000_000).toFixed(1)}M`
}

/** Copy-on-write session: the reducer edits this and hands back a new view. */
class Draft {
  readonly s: SessionView
  private itemsCopied = false

  constructor(prev: SessionView) {
    this.s = { ...prev, run: { ...prev.run } }
  }

  get items(): Item[] {
    if (!this.itemsCopied) {
      this.s.items = [...this.s.items]
      this.itemsCopied = true
    }
    return this.s.items
  }

  nextId(): number {
    return this.s.run.nextId++
  }

  push(item: Item): void {
    this.items.push(item)
  }

  /** Replace items matching `pred` with `fn(item)`. */
  map(fn: (it: Item) => Item): void {
    const items = this.items
    for (let i = 0; i < items.length; i++) items[i] = fn(items[i]!)
  }

  filter(pred: (it: Item) => boolean): void {
    this.s.items = this.items.filter(pred)
  }

  index(id: number | null): number {
    if (id === null) return -1
    // From the end: the rows looked up (the reply being written, the sub-agent group) are the newest.
    const items = this.s.items
    for (let i = items.length - 1; i >= 0; i--) if (items[i]!.id === id) return i
    return -1
  }

  // ── streaming text ──
  appendAssistant(chunk: string, now: number): void {
    if (!chunk) return
    const run = this.s.run
    const at = this.index(run.streamingId)
    const current = at >= 0 ? this.s.items[at] : undefined
    if (current?.kind === 'assistant') {
      this.items[at] = { ...current, text: current.text + chunk }
      return
    }
    const id = this.nextId()
    run.streamingId = id
    this.push({ kind: 'assistant', id, text: chunk, at: now, live: true })
  }

  endStreamingText(): void {
    const run = this.s.run
    const at = this.index(run.streamingId)
    const current = at >= 0 ? this.s.items[at] : undefined
    if (current?.kind === 'assistant') {
      const { live: _live, ...done } = current
      this.items[at] = done
    }
    run.streamingId = null
  }

  releaseHeld(now: number): void {
    const held = this.s.run.held
    if (!held) return
    this.s.run.held = ''
    this.appendAssistant(held, now)
  }

  /** Throw away the reply being written (a hook replaces it with a better one). */
  discardDraft(): void {
    this.s.run.held = ''
    const id = this.s.run.streamingId
    if (id !== null) this.filter((it) => it.id !== id)
    this.s.run.streamingId = null
  }

  finalizeThinking(): void {
    this.s.thinkingSince = null
  }

  appendKen(chunk: string): void {
    if (!chunk) return
    const run = this.s.run
    const at = this.index(run.kenStreamingId)
    const current = at >= 0 ? this.s.items[at] : undefined
    if (current?.kind === 'ken') {
      this.items[at] = { ...current, text: current.text + chunk }
      return
    }
    const id = this.nextId()
    run.kenStreamingId = id
    this.push({ kind: 'ken', id, text: chunk, live: true })
  }

  endKen(): void {
    const at = this.index(this.s.run.kenStreamingId)
    const current = at >= 0 ? this.s.items[at] : undefined
    if (current?.kind === 'ken') {
      const { live: _live, ...done } = current
      this.items[at] = done
    }
    this.s.run.kenStreamingId = null
  }

  patchSubagents(fn: (agents: SubAgentLine[]) => SubAgentLine[] | null): void {
    const at = this.index(this.s.run.subagentGroupId)
    const group = at >= 0 ? this.s.items[at] : undefined
    if (group?.kind !== 'subagent_group') return
    const agents = fn(group.agents)
    if (agents) this.items[at] = { ...group, agents }
  }
}

function askItem(d: Draft, prompt: AskUserPrompt): Item {
  return { kind: 'ask', id: d.nextId(), prompt }
}

function parseQueued(d: Data): { count: number; messages: QueuedMessage[] } {
  const messages = Array.isArray(d.messages)
    ? (d.messages as unknown[]).flatMap((m) => {
        const x = m as { id?: unknown; text?: unknown; delivering?: unknown }
        return typeof x?.id === 'string' && typeof x.text === 'string' ? [{ id: x.id, text: x.text, ...(x.delivering === true ? { delivering: true } : {}) }] : []
      })
    : []
  return { count: num(d.count) ?? messages.length, messages }
}

function parsePlanProgress(v: unknown): { total: number; completed: number[] } {
  const d = (v ?? {}) as Data
  const total = Math.max(0, Math.floor(num(d.total) ?? 0))
  const completed = Array.isArray(d.completed)
    ? (d.completed as unknown[]).filter((n): n is number => typeof n === 'number' && n >= 1 && n <= total)
    : []
  return { total, completed }
}

function parsePlanReview(v: unknown): SessionView['planReview'] {
  const d = v as Data | null
  if (!d || typeof d !== 'object' || typeof d.content !== 'string') return null
  return { planPath: typeof d.planPath === 'string' ? d.planPath : null, content: d.content }
}

/** Pending queue → clear the queued look from bubbles the agent has taken (FIFO, counted per text). */
function applyQueue(draft: Draft, d: Data): void {
  const s = draft.s
  const prevList = s.queued.messages
  const next = parseQueued(d)
  s.queued = next
  const cancelled = prevList.find((m) => m.id === d.cancelledId)
  const cancelledIndex = cancelled
    ? prevList.filter((m) => m.text === cancelled.text).findIndex((m) => m.id === cancelled.id)
    : -1
  const pending = new Map<string, number>()
  for (const m of next.messages) pending.set(m.text, (pending.get(m.text) ?? 0) + 1)
  const acked = { ...s.run.ackedQueue }
  for (const [text, count] of pending) if (count > (acked[text] ?? 0)) acked[text] = count
  s.run.ackedQueue = acked

  if (cancelled && cancelledIndex >= 0) {
    let n = 0
    draft.filter((it) => !(it.kind === 'user' && it.queued && it.text === cancelled.text && n++ === cancelledIndex))
  }
  const bubbles = new Map<string, number>()
  for (const it of s.items) {
    if (it.kind === 'user' && it.queued && acked[it.text] !== undefined) bubbles.set(it.text, (bubbles.get(it.text) ?? 0) + 1)
  }
  const clear = new Map<string, number>()
  for (const [text, count] of bubbles) {
    const consumed = count - (pending.get(text) ?? 0)
    if (consumed > 0) clear.set(text, consumed)
  }
  if (clear.size === 0) return
  draft.map((it) => {
    if (it.kind !== 'user' || !it.queued) return it
    const left = clear.get(it.text) ?? 0
    if (left <= 0) return it
    clear.set(it.text, left - 1)
    return { ...it, queued: false }
  })
}

function withPrCard(draft: Draft, pr: Data): void {
  if (typeof pr.url !== 'string' || typeof pr.number !== 'number') return
  const ref = { owner: str(pr.owner), repo: str(pr.repo), number: pr.number, url: pr.url }
  const after = pr.after === 'ship' || pr.after === 'changes' ? pr.after : undefined
  // The same PR again replaces its older card.
  draft.filter((it) => !(it.kind === 'pr_card' && it.pr.url === ref.url))
  draft.push({ kind: 'pr_card', id: draft.nextId(), pr: ref, ...(after ? { after } : {}) })
}

export function reduceSession(prev: SessionView, e: SessionEvent, now: number): SessionView {
  const d = (e.data && typeof e.data === 'object' ? e.data : {}) as Data
  const draft = new Draft(prev)
  const s = draft.s
  const run = s.run

  switch (e.type) {
    case 'ready': {
      // Every (re)connect replaces the state wholesale, as on the desktop.
      s.state = d as AgentState
      s.running = d.running === true
      s.runState = d.runState === 'cancelling' ? 'cancelling' : s.running ? 'running' : 'idle'
      s.status = s.runState === 'cancelling' ? 'cancelling…' : s.running ? s.status : 'ready'
      s.planReview = parsePlanReview(d.pendingPlan)
      s.tasks = Array.isArray(d.tasks) ? d.tasks : []
      s.autopilotReviewing = d.reviewPending === true
      s.kenRunning = d.kenRunning === true
      if (typeof d.contextTokens === 'number') s.contextTokens = d.contextTokens
      if (d.planProgress) s.planProgress = parsePlanProgress(d.planProgress)
      if (d.queued && typeof d.queued === 'object') s.queued = parseQueued(d.queued as Data)
      if (!s.running) {
        s.liveTools = []
        s.thinkingSince = null
      }
      run.sofar = str(d.streamingReply)
      // What the phone missed before it joined: a pre-final hook already armed (its draft stays held).
      if (s.running && Array.isArray(d.armedHooks)) {
        run.armed = (d.armedHooks as unknown[]).filter((k): k is HookKind => k === 'ideal' || k === 'verification')
        if (run.armed.length === 0) draft.releaseHeld(now)
      }
      // ...and a compaction already under way, or one that finished while the stream was down.
      if (d.compacting === true && run.compactionId === null) {
        const id = draft.nextId()
        run.compactionId = id
        draft.push({ kind: 'compaction', id, status: 'running' })
      } else if (d.compacting === false && run.compactionId !== null) {
        const id = run.compactionId
        run.compactionId = null
        draft.map((it) => (it.kind === 'compaction' && it.id === id ? { ...it, status: 'done' } : it))
      }
      if (Array.isArray(d.openAsks)) {
        // Close cards this daemon can't answer any more; show ones it still waits on.
        const open = new Set((d.openAsks as unknown[]).filter((x): x is string => typeof x === 'string'))
        draft.map((it) => (it.kind === 'ask' && !it.sent && !it.cancelled && !open.has(it.prompt.id) ? { ...it, cancelled: true } : it))
        const shown = new Set(s.items.flatMap((it) => (it.kind === 'ask' ? [it.prompt.id] : [])))
        const prompts = Array.isArray(d.openAskPrompts) ? (d.openAskPrompts as unknown[]).filter(isAskUserPrompt) : []
        for (const p of prompts) if (!shown.has(p.id)) draft.push(askItem(draft, p))
      }
      break
    }
    case 'play_prompt': {
      // A message the daemon delivered (a job, a notice, or a coder's reply): no client sent it.
      if (typeof d.text !== 'string') break
      draft.endStreamingText()
      const play = playBubbleOf(d)
      draft.push({ kind: 'user', id: draft.nextId(), text: d.text, at: now, ...(play ? { play } : {}) })
      break
    }
    case 'run_stopped':
      draft.push({ kind: 'info', id: draft.nextId(), text: stoppedText(d.source) })
      break
    case 'live_preview_prompt': {
      const text = str(d.text)
      if (text.trim()) draft.push({ kind: 'user', id: draft.nextId(), text, at: now })
      break
    }
    case 'run_start':
      s.running = true
      s.runState = 'running'
      draft.endStreamingText()
      run.fromId = run.nextId - 1
      run.subagentGroupId = null
      run.compactionId = null
      run.turnEnded = false
      run.errored = false
      run.armed = []
      run.held = ''
      s.runStartedAt = now
      s.tokens = 0
      s.liveTools = []
      s.thinkingSince = null
      s.status = 'thinking…'
      s.workState = 'working'
      s.sendingAt = null
      break
    case 'retry':
      if (s.running && d.silent !== true) s.workState = 'retrying'
      break
    case 'max_turns':
      if (s.running && d.continued !== true) s.workState = 'interrupted'
      break
    case 'thinking_delta':
      if (s.thinkingSince === null) s.thinkingSince = now
      if (s.workState === 'retrying') s.workState = 'working'
      break
    case 'text_delta': {
      if (s.workState === 'retrying') s.workState = 'working'
      draft.finalizeThinking()
      const chunk = str(d.text)
      if (run.turnEnded) {
        run.turnEnded = false
        draft.endStreamingText()
      }
      const offset = num(d.offset)
      if (run.streamingId === null && run.held === '') run.replyEnd = 0
      // Joined mid-reply (or the stream dropped): put back what this phone missed, from `ready`'s copy.
      const missed = offset !== undefined && chunk !== '' && offset > run.replyEnd ? missedText(run.sofar, run.replyEnd, offset) : ''
      if (offset !== undefined) run.replyEnd = offset + chunk.length
      run.sofar = ''
      // Under an armed pre-final hook the reply is held: the hook may replace it.
      if (run.armed.length > 0) run.held += missed + chunk
      else draft.appendAssistant(missed + chunk, now)
      break
    }
    case 'server_tool_call':
      draft.finalizeThinking()
      draft.releaseHeld(now)
      draft.endStreamingText()
      break
    case 'tool_call_start': {
      if (s.workState === 'retrying') s.workState = 'working'
      draft.finalizeThinking()
      draft.releaseHeld(now)
      draft.endStreamingText()
      const toolCallId = str(d.toolCallId)
      const name = str(d.name, 'tool')
      const args = (d.args && typeof d.args === 'object' ? d.args : {}) as Record<string, unknown>
      s.liveTools = [...s.liveTools, { toolCallId, name, args, status: 'running' as const }].slice(-LIVE_TOOL_CAP)
      if (inToolBlock(name)) {
        const blockId = draft.nextId()
        s.items = withToolStart(draft.items, { toolCallId, name, args, status: 'running', at: now }, blockId)
      }
      if (name === 'subagent') {
        const agent: SubAgentLine = {
          toolCallId,
          ...(typeof args.agent === 'string' ? { agentName: args.agent } : {}),
          status: 'running',
          activities: [],
          toolUseCount: 0,
        }
        if (run.subagentGroupId !== null && draft.index(run.subagentGroupId) >= 0) {
          draft.patchSubagents((agents) => [...agents, agent])
        } else {
          const id = draft.nextId()
          run.subagentGroupId = id
          draft.push({ kind: 'subagent_group', id, agents: [agent] })
        }
      }
      if (name === 'generate_image') {
        draft.push({
          kind: 'generating_image',
          id: draft.nextId(),
          prompt: typeof args.prompt === 'string' ? args.prompt : 'Generating an image…',
          toolCallId,
          startedAt: now,
        })
      }
      break
    }
    case 'tool_call_update': {
      const id = str(d.toolCallId)
      const update = d.update as { toolUseCount?: number; currentActivity?: string } | undefined
      if (!update) break
      draft.patchSubagents((agents) => {
        const i = agents.findIndex((a) => a.toolCallId === id)
        if (i < 0) return null
        const a = agents[i]!
        const last = a.activities[a.activities.length - 1]
        const activity = update.currentActivity
        const activities = activity && activity !== last ? [...a.activities, activity].slice(-SUBAGENT_ACTIVITY_CAP) : a.activities
        const toolUseCount = update.toolUseCount ?? a.toolUseCount
        if (activities === a.activities && toolUseCount === a.toolUseCount) return null
        const next = [...agents]
        next[i] = { ...a, activities, toolUseCount }
        return next
      })
      break
    }
    case 'subagent_state': {
      const id = str(d.agent_id)
      const activity = typeof d.current_activity === 'string' ? d.current_activity : undefined
      const status = d.status === 'error' || d.status === 'failed' ? 'error' : d.status === 'done' || d.status === 'completed' ? 'done' : undefined
      draft.patchSubagents((agents) => {
        const i = agents.findIndex((a) => a.toolCallId === id)
        if (i < 0) return null
        const a = agents[i]!
        const activities = activity && activity !== a.activities[a.activities.length - 1] ? [...a.activities, activity].slice(-SUBAGENT_ACTIVITY_CAP) : a.activities
        const next = [...agents]
        next[i] = { ...a, activities, ...(status ? { status } : {}) }
        return next
      })
      break
    }
    case 'tool_call_end': {
      const id = str(d.toolCallId)
      const isError = d.isError === true
      const result = typeof d.result === 'string' ? d.result.slice(0, 4000) : undefined
      const details = d.details as { durationMs?: number; imagePreviews?: { mediaType: string; base64: string; path?: string }[] } | undefined
      draft.patchSubagents((agents) =>
        agents.some((a) => a.toolCallId === id)
          ? agents.map((a) =>
              a.toolCallId === id
                ? { ...a, status: isError ? 'error' : 'done', ...(details?.durationMs !== undefined ? { durationMs: details.durationMs } : {}) }
                : a,
            )
          : null,
      )
      s.liveTools = s.liveTools.map((t): LiveTool =>
        t.toolCallId === id ? { ...t, status: 'done', isError, ...(result !== undefined ? { result } : {}) } : t,
      )
      s.items = withToolEnd(draft.items, id, isError, result)
      draft.filter((it) => it.kind !== 'generating_image' || it.toolCallId !== id)
      const previews = details?.imagePreviews
      if (Array.isArray(previews) && previews.length > 0) {
        draft.endStreamingText()
        draft.push({
          kind: 'images',
          id: draft.nextId(),
          images: previews.map((p) => ({ src: `data:${p.mediaType};base64,${p.base64}`, ...(p.path ? { path: p.path } : {}) })),
        })
      }
      // Recordings (browser/device record → stop) show as their own cards.
      const videos = videosFromDetails(details)
      if (videos.length > 0) {
        draft.endStreamingText()
        draft.push({ kind: 'videos', id: draft.nextId(), videos })
      }
      // A Proof keeps one card that moves from plan to verdict.
      const proof = proofFromDetails(details)
      if (proof) {
        draft.endStreamingText()
        s.items = upsertProof(draft.items, proof, () => draft.nextId())
      }
      break
    }
    case 'turn_end': {
      run.turnEnded = true
      const usage = d.usage as { inputTokens?: number; outputTokens?: number; cacheRead?: number; cacheWrite?: number } | undefined
      if (usage) {
        if (typeof usage.outputTokens === 'number') s.tokens += usage.outputTokens
        const input = (usage.inputTokens ?? 0) + (usage.cacheRead ?? 0) + (usage.cacheWrite ?? 0)
        const anthropic = s.state?.provider === 'anthropic'
        s.contextTokens = input + (anthropic ? 0 : (usage.outputTokens ?? 0))
      }
      break
    }
    case 'truncated':
      // A reply cut off at the output limit continues mid-sentence: one bubble.
      if (d.continued === true) run.turnEnded = false
      else if (s.running) s.workState = 'interrupted'
      break
    case 'agent_done': {
      draft.releaseHeld(now)
      const out = (d.totalUsage as { outputTokens?: number } | undefined)?.outputTokens
      if (typeof out === 'number' && out > s.tokens) s.tokens = out
      break
    }
    case 'stream_rule_triggered': {
      draft.discardDraft()
      const names = Array.isArray(d.rules) ? (d.rules as unknown[]).map(String).join(', ') : ''
      draft.push({ kind: 'info', id: draft.nextId(), text: `Rule "${names || 'stream rule'}" caught the reply mid-stream, retrying` })
      break
    }
    case 'compaction_start': {
      const id = draft.nextId()
      run.compactionId = id
      draft.endStreamingText()
      draft.push({ kind: 'compaction', id, status: 'running' })
      break
    }
    case 'compaction_end': {
      const id = run.compactionId
      run.compactionId = null
      if (d.compacted === false) draft.filter((it) => !(it.kind === 'compaction' && it.id === id))
      else
        draft.map((it) =>
          it.kind === 'compaction' && it.id === id
            ? { ...it, status: 'done', ...(num(d.originalCount) !== undefined ? { originalCount: num(d.originalCount) } : {}), ...(num(d.newCount) !== undefined ? { newCount: num(d.newCount) } : {}) }
            : it,
        )
      break
    }
    case 'run_cancelling':
      s.running = true
      s.runState = 'cancelling'
      s.status = 'cancelling…'
      break
    case 'cancel_failed':
      s.running = true
      s.runState = 'running'
      s.status = "Couldn't stop it; the agent is still working."
      break
    case 'error':
    case 'ken_error':
    case 'autopilot_error':
      draft.push({ kind: 'error', id: draft.nextId(), ...readChatError(d, e.type) })
      if (e.type === 'error' && s.running) run.errored = true
      if (e.type === 'ken_error') {
        s.kenRunning = false
        draft.endKen()
      }
      if (e.type === 'autopilot_error') s.autopilotReviewing = false
      break
    case 'run_end': {
      draft.releaseHeld(now)
      run.armed = []
      s.running = false
      s.runState = 'idle'
      s.workState = 'working'
      draft.endStreamingText()
      draft.finalizeThinking()
      const cancelled = d.cancelled === true
      const failed = run.errored || d.failed === true
      run.errored = false
      if (cancelled) s.autopilotReviewing = false
      draft.map((it) => {
        if (it.kind === 'user' && it.queued) return { ...it, queued: false }
        // Only a cancelled run closes an open question (autopilot ends runs while one waits).
        if (cancelled && it.kind === 'ask' && !it.sent && !it.cancelled) return { ...it, cancelled: true }
        return it
      })
      s.liveTools = []
      s.items = withToolsClosed(draft.items, run.fromId, now, s.runStartedAt ? now - s.runStartedAt : 0)
      draft.filter((it) => it.kind !== 'generating_image')
      draft.patchSubagents((agents) =>
        agents.map((a) => (a.status === 'running' ? { ...a, status: cancelled ? 'error' : 'done' } : a)),
      )
      if (cancelled) {
        const at = draft.index(run.subagentGroupId)
        const g = at >= 0 ? s.items[at] : undefined
        if (g?.kind === 'subagent_group') draft.items[at] = { ...g, aborted: true }
      }
      if (cancelled) s.status = 'Stopped'
      else {
        const verb = d.unverified === true ? 'Unverified' : failed ? 'Task failed after' : 'Response ready in'
        const parts = [`${verb} ${formatElapsed(s.runStartedAt ? now - s.runStartedAt : 0)}`]
        if (s.tokens > 0) parts.push(`↓ ${formatTokens(s.tokens)} tokens`)
        s.status = parts.join(' · ')
      }
      s.runStartedAt = null
      break
    }
    case 'model_change':
    case 'chat_agent_change':
    case 'ken_model_change':
      if (s.state) s.state = { ...s.state, ...(d as AgentState) }
      break
    case 'thinking_change':
      if (s.state)
        s.state = {
          ...s.state,
          thinkingLevel: (d.thinkingLevel as string | null) ?? null,
          supportedThinkingLevels: Array.isArray(d.supportedThinkingLevels) ? (d.supportedThinkingLevels as string[]) : [],
        }
      break
    case 'goal_state': {
      const goal = s.state?.goal
      if (!s.state || !goal || goal.id !== d.id) break
      s.state = {
        ...s.state,
        goal: {
          ...goal,
          phase: d.phase === 'active' || d.phase === 'briefing' ? d.phase : goal.phase,
          paused: typeof d.paused === 'boolean' ? d.paused : goal.paused,
        },
      }
      break
    }
    case 'plan_mode':
      if (s.state) s.state = { ...s.state, planMode: d.active === true }
      break
    case 'plan_enter':
      if (s.state) s.state = { ...s.state, planMode: true }
      draft.push({ kind: 'plan', id: draft.nextId(), reason: str(d.reason) })
      break
    case 'plan_exit':
      if (s.state) s.state = { ...s.state, planMode: false }
      // Not the user's yet: plan_review opens it once the run has settled.
      s.planReview = null
      break
    case 'plan_review':
      s.planReview = parsePlanReview(d)
      break
    case 'plan_progress':
      s.planProgress = parsePlanProgress(d)
      break
    case 'autopilot_plan_accepted':
      s.planReview = null
      s.autopilotReviewing = false
      draft.endStreamingText()
      draft.push({ kind: 'autopilot', id: draft.nextId(), phase: 'plan_approved', ...(typeof d.reason === 'string' ? { reason: d.reason } : {}) })
      break
    case 'autopilot_prompted':
      s.planReview = null
      s.autopilotReviewing = false
      draft.push({ kind: 'autopilot', id: draft.nextId(), phase: 'prompted', ...(typeof d.body === 'string' ? { body: d.body } : {}) })
      break
    case 'autopilot_review_start':
      s.autopilotReviewing = true
      break
    case 'autopilot_ignored':
      s.autopilotReviewing = false
      break
    case 'autopilot_done':
    case 'autopilot_human':
    case 'autopilot_capped':
      s.autopilotReviewing = false
      draft.push({
        kind: 'autopilot',
        id: draft.nextId(),
        phase: e.type === 'autopilot_done' ? 'done' : e.type === 'autopilot_human' ? 'human' : 'capped',
        ...(typeof d.reason === 'string' ? { reason: d.reason } : {}),
      })
      break
    case 'ask_user':
      if (isAskUserPrompt(d)) draft.push(askItem(draft, d))
      break
    case 'ask_user_deferred':
      draft.map((it) => (it.kind === 'ask' && it.prompt.id === d.id && !it.sent ? { ...it, deferred: true } : it))
      break
    case 'ask_user_answered': {
      if (typeof d.id !== 'string' || !d.answers || typeof d.answers !== 'object') break
      const answers: AskAnswers = {}
      for (const [k, v] of Object.entries(d.answers as Data)) {
        if (typeof v === 'string') answers[k] = v
        else if (Array.isArray(v) && v.every((x) => typeof x === 'string')) answers[k] = v as string[]
      }
      draft.map((it) => (it.kind === 'ask' && it.prompt.id === d.id ? { ...it, answers, sent: true, answeredBy: 'ken' } : it))
      break
    }
    case 'ask_user_left':
      draft.map((it) => (it.kind === 'ask' && it.prompt.id === d.id ? { ...it, kenLeft: str(d.reason) } : it))
      break
    case 'ask_user_closed': {
      const ids = new Set(Array.isArray(d.ids) ? (d.ids as unknown[]).filter((x): x is string => typeof x === 'string') : [])
      draft.map((it) => (it.kind === 'ask' && ids.has(it.prompt.id) && !it.sent ? { ...it, cancelled: true } : it))
      break
    }
    case 'mcp_elicit':
      if (typeof d.id === 'string') s.mcpElicit = { ...d, id: d.id }
      break
    case 'tasks':
      s.tasks = Array.isArray(d.tasks) ? d.tasks : []
      break
    case 'task_start':
    case 'fix_all_step':
      draft.push({ kind: 'task', id: draft.nextId(), title: str(d.title) })
      break
    case 'queued':
      applyQueue(draft, d)
      break
    case 'pr_card':
      draft.endStreamingText()
      withPrCard(draft, d)
      break
    case 'checkout_notice':
      if (typeof d.text === 'string' && d.text) draft.push({ kind: 'info', id: draft.nextId(), text: d.text })
      break
    case 'security_block':
      draft.endStreamingText()
      {
        const rule = str(d.rule)
        const target = str(d.target)
        const last = s.items[s.items.length - 1]
        // The same block again (a retry) bumps the last row's ×N instead of filling the chat.
        if (last?.kind === 'security' && last.rule === rule && last.target === target) draft.items[draft.items.length - 1] = { ...last, count: (last.count ?? 1) + 1 }
        else draft.push({ kind: 'security', id: draft.nextId(), rule, target })
      }
      break
    case 'hook_armed': {
      const kind = str(d.kind, 'ideal')
      if (kind !== 'ideal' && kind !== 'verification') break
      if (d.armed !== false) {
        if (!run.armed.includes(kind)) run.armed = [...run.armed, kind]
        break
      }
      run.armed = run.armed.filter((k) => k !== kind)
      if (run.armed.length === 0) draft.releaseHeld(now)
      break
    }
    case 'hook': {
      const kind = str(d.kind, 'ideal') as HookKind
      if (!['ideal', 'verification', 'loop_break', 'regrounding'].includes(kind)) break
      if (kind === 'ideal' || kind === 'verification') draft.discardDraft()
      else {
        draft.releaseHeld(now)
        draft.endStreamingText()
      }
      const last = s.items[s.items.length - 1]
      const reason = kind === 'verification' && (d.verificationReason === 'recheck' || d.verificationReason === 'check_review') ? d.verificationReason : undefined
      // One review can inject several times; the notice is the same sentence each time.
      if (!(last?.kind === 'hook' && last.hook === kind && last.verificationReason === reason)) draft.push({ kind: 'hook', id: draft.nextId(), hook: kind, ...(reason ? { verificationReason: reason } : {}) })
      break
    }
    case 'session_reset': {
      run.ackedQueue = {}
      run.armed = []
      run.held = ''
      run.replyEnd = 0
      run.sofar = ''
      run.streamingId = null
      run.subagentGroupId = null
      {
        // An Accept's reset: its decision row leads the fresh transcript (as on the desktop).
        const decision = run.pendingDecision
        run.pendingDecision = null
        s.items = decision ? [{ kind: 'plan_decision', id: run.nextId++, decision }] : []
      }
      s.status = 'ready'
      s.liveTools = []
      s.tokens = 0
      s.contextTokens = 0
      s.planReview = null
      s.queued = { count: 0, messages: [] }
      const total = num(d.planTotal)
      s.planProgress = { total: total !== undefined ? Math.max(0, Math.floor(total)) : 0, completed: [] }
      if (s.state) {
        const title = typeof d.sessionTitle === 'string' && d.sessionTitle.trim() ? d.sessionTitle : undefined
        s.state = { ...s.state, sessionTitle: title, sessionPath: typeof d.sessionPath === 'string' ? d.sessionPath : null }
      }
      break
    }
    case 'extras':
      if (s.state) {
        const next = { ...s.state }
        for (const key of ['contextWindow', 'gitBranch', 'isGitRepo', 'gitDirtyFileCount', 'gitHubIssues', 'gitHubPRs', 'gitHubRepoUrl', 'gitHubCI', 'projectHealth', 'worktreeOf', 'ggWorktreeOf']) {
          if (d[key] !== undefined) next[key] = d[key]
        }
        s.state = next
      }
      break
    // Ken (the mentor) streams into his own bubble.
    case 'ken_run_start':
      s.kenRunning = true
      s.kenStartedAt = now
      draft.endKen()
      break
    case 'ken_text_delta':
      draft.appendKen(str(d.text))
      break
    case 'ken_tool_call_start':
    case 'ken_server_tool_call':
      draft.endKen()
      break
    case 'ken_run_end':
      s.kenRunning = false
      s.kenStartedAt = null
      draft.endKen()
      break
    // A `!` command the user ran from this phone.
    case 'shell_output': {
      const id = run.shellRows[str(d.id)]
      if (id === undefined || typeof d.chunk !== 'string') break
      const chunk = d.chunk
      draft.map((it) => (it.kind === 'shell' && it.id === id ? { ...it, output: (it.output + chunk).slice(-64_000) } : it))
      break
    }
    case 'shell_end': {
      const runId = str(d.id)
      const id = run.shellRows[runId]
      if (id === undefined) break
      const { [runId]: _done, ...rest } = run.shellRows
      run.shellRows = rest
      draft.map((it) =>
        it.kind === 'shell' && it.id === id
          ? {
              ...it,
              status: 'done',
              exitCode: typeof d.exitCode === 'number' ? d.exitCode : null,
              ...(typeof d.durationMs === 'number' ? { durationMs: d.durationMs } : {}),
              cancelled: d.cancelled === true,
              ...(typeof d.error === 'string' ? { error: d.error, status: 'failed' as const } : {}),
            }
          : it,
      )
      break
    }
    default:
      return prev
  }
  return s
}

// ── Local actions (the phone's own optimistic rows) ──

/** Your late answer to a question the agent moved on from: it joins the chat as your message, without starting a send. */
export function addAnswerMessage(prev: SessionView, text: string, now: number, reply?: Extract<Item, { kind: 'user' }>['reply']): SessionView {
  const draft = new Draft(prev)
  draft.push({ kind: 'user', id: draft.nextId(), text, at: now, ...(reply ? { reply } : {}), ...(prev.running ? { queued: true } : {}) })
  return draft.s
}

/** The user's message, shown at once; `queued` while a run is working. */
export function addUserMessage(
  prev: SessionView,
  input: { text: string; images?: string[]; attachments?: { kind: 'file' | 'video'; name: string }[]; kenSent?: boolean },
  now: number,
): SessionView {
  const draft = new Draft(prev)
  draft.push({
    kind: 'user',
    id: draft.nextId(),
    text: input.text,
    at: now,
    ...(input.images?.length ? { images: input.images } : {}),
    ...(input.attachments?.length ? { attachments: input.attachments } : {}),
    ...(input.kenSent ? { kenSent: true } : {}),
    ...(prev.running ? { queued: true } : {}),
  })
  if (!prev.running) draft.s.sendingAt = now
  return draft.s
}

/** A send that failed or never started a run: the working line stops saying "Sending…". */
export function clearSending(prev: SessionView, sentAt: number): SessionView {
  return prev.sendingAt === sentAt ? { ...prev, sendingAt: null } : prev
}

/** Record answers on a question card; `sent` once every question has one. */
export function answerAsk(prev: SessionView, promptId: string, answers: AskAnswers): SessionView {
  const draft = new Draft(prev)
  draft.map((it) => {
    if (it.kind !== 'ask' || it.prompt.id !== promptId) return it
    const merged = { ...it.answers, ...answers }
    const complete = it.prompt.questions.every((q) => merged[q.id] !== undefined)
    return { ...it, answers: merged, ...(complete ? { sent: true } : {}) }
  })
  return draft.s
}

/** A send that didn't reach the computer: the question is open again, with the answers it had before. */
export function reopenAsk(prev: SessionView, promptId: string, answers: AskAnswers | undefined): SessionView {
  const draft = new Draft(prev)
  draft.map((it) => {
    if (it.kind !== 'ask' || it.prompt.id !== promptId) return it
    const { sent: _sent, answers: _answers, ...rest } = it
    return answers ? { ...rest, answers } : rest
  })
  return draft.s
}

export function skipAsk(prev: SessionView, promptId: string): SessionView {
  const draft = new Draft(prev)
  draft.map((it) => (it.kind === 'ask' && it.prompt.id === promptId ? { ...it, cancelled: true } : it))
  return draft.s
}

export function addShellRow(prev: SessionView, runId: string, command: string, now?: number): SessionView {
  const draft = new Draft(prev)
  const id = draft.nextId()
  draft.s.run.shellRows = { ...draft.s.run.shellRows, [runId]: id }
  draft.push({ kind: 'shell', id, runId, command, status: 'running', output: '', ...(now !== undefined ? { startedAt: now } : {}) })
  return draft.s
}

export function failShellRow(prev: SessionView, runId: string, error: string): SessionView {
  const draft = new Draft(prev)
  const id = draft.s.run.shellRows[runId]
  if (id === undefined) return prev
  const { [runId]: _gone, ...rest } = draft.s.run.shellRows
  draft.s.run.shellRows = rest
  draft.map((it) => (it.kind === 'shell' && it.id === id ? { ...it, status: 'failed', error } : it))
  return draft.s
}

export function closePlanReview(prev: SessionView, decision: 'accepted' | 'revise' | 'rejected'): SessionView {
  const draft = new Draft(prev)
  draft.s.planReview = null
  draft.push({ kind: 'plan_decision', id: draft.nextId(), decision })
  draft.s.run.pendingDecision = decision === 'accepted' ? decision : null
  return draft.s
}

export function clearElicit(prev: SessionView): SessionView {
  return { ...prev, mcpElicit: null }
}

/** Swap in a transcript rebuilt from /history (opening a conversation). */
export function withHistory(prev: SessionView, items: Item[]): SessionView {
  const top = items.reduce((n, it) => Math.max(n, it.id), 0)
  return { ...prev, items, run: { ...prev.run, nextId: Math.max(prev.run.nextId, top + 1), streamingId: null } }
}
