// A resumed conversation's transcript, rebuilt from GET /history the way the
// desktop hydrates it (gg-app/src/agent.ts HistoryEntry).
import { readChatError, stoppedText } from './session'
import type { PlayBubble, Proof, VisualMedia } from '../wire/protocol'
import { mergeProofRows } from './proof'
import type { Item, PrRef } from './types'

export interface HistoryEntry {
  role: 'user' | 'assistant'
  text: string
  at?: number
  images?: string[]
  attachments?: { kind: 'file' | 'video'; name: string }[]
  hook?: 'ideal' | 'loop_break' | 'regrounding' | null
  command?: boolean
  compacted?: boolean
  compactionCounts?: { originalCount: number; newCount: number }
  ken?: boolean
  autopilot?: { phase: 'prompted' | 'done' | 'human' | 'capped' | 'plan_approved'; reason?: string; body?: string }
  kenSent?: boolean
  plan?: { reason: string }
  task?: { title: string }
  error?: Record<string, unknown> & { scope?: string }
  infoKind?: string
  security?: { rule: string; target: string }
  shell?: { runId: string; command: string; exitCode: number | null; durationMs: number; cancelled: boolean; output: string; error?: string }
  checkoutNotice?: string
  stopped?: { source: string | null }
  prCard?: PrRef & { after?: 'ship' | 'changes' }
  toolImages?: { src: string; path?: string }[]
  /** Recordings a browser or device call saved (same as live `videos` items). */
  toolVideos?: VisualMedia[]
  /** A Proof card as its proof.json stands now (same as live `proof` items). */
  proof?: Proof
  subagentGroup?: { agentName?: string; status: 'done' | 'error'; toolUseCount: number }[]
  /** A run of tool calls between reply text (same as live `tools` items). */
  tools?: {
    /** `running`: no result yet and the session is running, so the call is still going. */
    calls: { id: string; name: string; args: Record<string, unknown>; isError: boolean; result?: string; at?: number; running?: true }[]
    /** The turn's last block: the turn's time, for "Worked for …". */
    turnMs?: number
  }
  /** A Play message or a coder's reply, on a user entry. */
  play?: PlayBubble
}

export function itemsFromHistory(entries: readonly HistoryEntry[]): Item[] {
  const items: Item[] = []
  let id = 0
  const next = () => ++id
  for (const e of entries) {
    if (!e || typeof e !== 'object') continue
    if (e.error) {
      items.push({ kind: 'error', id: next(), ...readChatError(e.error, e.error.scope ?? 'error'), historical: true })
      continue
    }
    if (e.stopped) {
      items.push({ kind: 'info', id: next(), text: stoppedText(e.stopped.source) })
      continue
    }
    if (e.checkoutNotice) {
      items.push({ kind: 'info', id: next(), text: e.checkoutNotice })
      continue
    }
    if (e.security) {
      const last = items[items.length - 1]
      // Consecutive identical blocks fold into one ×N row, as live (desktop collapseSecurityRows).
      if (last?.kind === 'security' && last.rule === e.security.rule && last.target === e.security.target) items[items.length - 1] = { ...last, count: (last.count ?? 1) + 1 }
      else items.push({ kind: 'security', id: next(), rule: e.security.rule, target: e.security.target })
      continue
    }
    if (e.plan) {
      items.push({ kind: 'plan', id: next(), reason: e.plan.reason })
      continue
    }
    if (e.task) {
      items.push({ kind: 'task', id: next(), title: e.task.title })
      continue
    }
    if (e.autopilot) {
      items.push({ kind: 'autopilot', id: next(), phase: e.autopilot.phase, ...(e.autopilot.reason ? { reason: e.autopilot.reason } : {}), ...(e.autopilot.body ? { body: e.autopilot.body } : {}) })
      continue
    }
    if (e.prCard && typeof e.prCard.url === 'string') {
      const { after, ...pr } = e.prCard
      items.push({ kind: 'pr_card', id: next(), pr, ...(after ? { after } : {}) })
      continue
    }
    if (e.shell) {
      items.push({
        kind: 'shell',
        id: next(),
        runId: e.shell.runId,
        command: e.shell.command,
        status: e.shell.error ? 'failed' : 'done',
        output: e.shell.output,
        exitCode: e.shell.exitCode,
        durationMs: e.shell.durationMs,
        cancelled: e.shell.cancelled,
        ...(e.shell.error ? { error: e.shell.error } : {}),
      })
      continue
    }
    if (e.tools?.calls.length) {
      const calls = e.tools.calls
      // A call still going keeps its block open, as live, until its end event or the run's.
      const going = calls.some((c) => c.running)
      items.push({
        kind: 'tools',
        id: next(),
        tools: calls.map((c) => ({
          toolCallId: c.id,
          name: c.name,
          args: c.args ?? {},
          status: c.running ? ('running' as const) : ('done' as const),
          isError: c.isError === true,
          ...(c.result !== undefined ? { result: c.result } : {}),
          ...(c.at !== undefined ? { at: c.at } : {}),
        })),
        ...(calls[0]?.at !== undefined ? { startedAt: calls[0].at } : {}),
        ...(going ? {} : { endedAt: calls[calls.length - 1]?.at ?? 0 }),
        ...(e.tools.turnMs !== undefined ? { turnMs: e.tools.turnMs } : {}),
      })
      continue
    }
    if (e.toolImages?.length) {
      items.push({ kind: 'images', id: next(), images: e.toolImages })
      continue
    }
    if (e.toolVideos?.length) {
      items.push({ kind: 'videos', id: next(), videos: e.toolVideos })
      continue
    }
    if (e.proof && typeof e.proof.id === 'string') {
      items.push({ kind: 'proof', id: next(), proof: { ...e.proof, evidence: e.proof.evidence ?? [], steps: e.proof.steps ?? [], plan: e.proof.plan ?? [] } })
      continue
    }
    if (e.subagentGroup?.length) {
      items.push({
        kind: 'subagent_group',
        id: next(),
        agents: e.subagentGroup.map((a, i) => ({
          toolCallId: `history-${id}-${i}`,
          ...(a.agentName ? { agentName: a.agentName } : {}),
          status: a.status,
          activities: [],
          toolUseCount: a.toolUseCount,
        })),
      })
      continue
    }
    if (e.compacted) {
      items.push({
        kind: 'compaction',
        id: next(),
        status: 'done',
        ...(e.compactionCounts ? { originalCount: e.compactionCounts.originalCount, newCount: e.compactionCounts.newCount } : {}),
      })
      continue
    }
    if (e.role === 'user' && e.hook) {
      items.push({ kind: 'hook', id: next(), hook: e.hook })
      continue
    }
    if (e.role === 'user') {
      items.push({
        kind: 'user',
        id: next(),
        text: e.text,
        ...(e.at ? { at: e.at } : {}),
        ...(e.images?.length ? { images: e.images } : {}),
        ...(e.attachments?.length ? { attachments: e.attachments } : {}),
        ...(e.command ? { command: true } : {}),
        ...(e.ken ? { ken: true } : {}),
        ...(e.kenSent ? { kenSent: true } : {}),
        ...(e.play ? { play: e.play } : {}),
      })
      continue
    }
    if (!e.text.trim()) continue
    if (e.ken) items.push({ kind: 'ken', id: next(), text: e.text })
    else items.push({ kind: 'assistant', id: next(), text: e.text, ...(e.at ? { at: e.at } : {}) })
  }
  return mergeProofRows(items)
}
