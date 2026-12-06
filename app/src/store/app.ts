// The phone's whole state: the pairing, the link, the live session list, and
// the sessions it has open. Screens read it through `useApp`; actions talk to
// the computer through the link.
import type { Credentials, LinkStatus, Reply } from '../wire/link'
import type { PhoneLiveSession, PhoneMachine, PhoneOpenSessionResponse, WorkspaceMode, ChatAgentId } from '../wire/protocol'
import { itemsFromHistory, type HistoryEntry } from './history'
import {
  addShellRow,
  addUserMessage,
  answerAsk,
  clearElicit,
  closePlanReview,
  failShellRow,
  reduceSession,
  skipAsk,
  withHistory,
} from './session'
import { emptySession, type AskAnswers, type SessionView } from './types'

/** The slice of PhoneLink the store uses (a fake in tests). */
export interface LinkLike {
  readonly status: LinkStatus
  readonly machine: PhoneMachine | null
  readonly reason: string | null
  start(): void
  stop(): void
  onStatus(cb: (s: LinkStatus) => void): () => void
  onLive(cb: (sessions: PhoneLiveSession[]) => void): () => void
  onOnline(cb: () => void): () => void
  request<T = unknown>(method: 'GET' | 'POST' | 'DELETE', path: string, opts?: { session?: string; body?: unknown; timeoutMs?: number }): Promise<Reply<T>>
  call<T = unknown>(method: 'GET' | 'POST' | 'DELETE', path: string, opts?: { session?: string; body?: unknown; timeoutMs?: number }): Promise<T>
  subscribe(session: string, cb: (type: string, data: unknown) => void): () => void
}

export interface AppDeps {
  makeLink(creds: Credentials): LinkLike
  loadCredentials(): Credentials | null
  saveCredentials(creds: Credentials | null): void
  now?: () => number
}

export interface Attachment {
  kind: 'image' | 'video' | 'file'
  name: string
  mediaType: string
  data: string
}

export interface OpenSession {
  key: string
  sessionId: string | null
  sessionPath: string | null
  cwd: string
  mode: WorkspaceMode
  chatAgent?: ChatAgentId
  view: SessionView
  /** Opening, or reopening after a reconnect. */
  opening: boolean
  error: string | null
}

export interface AppState {
  paired: Credentials | null
  link: LinkStatus | 'unpaired'
  linkReason: string | null
  machine: PhoneMachine | null
  live: PhoneLiveSession[]
  sessions: Record<string, OpenSession>
  currentKey: string | null
}

/** What the desktop sends with an accepted plan (gg-app/src/chat-title.ts). */
export const IMPLEMENT_PLAN_PROMPT = 'The plan has been approved. Implement it now, following each step in order.'

let keySeq = 0

export class AppStore {
  private state: AppState
  private listeners = new Set<() => void>()
  private link: LinkLike | null = null
  private linkOff: (() => void)[] = []
  private unsubs = new Map<string, () => void>()
  private readonly now: () => number

  constructor(private readonly deps: AppDeps) {
    this.now = deps.now ?? (() => Date.now())
    const paired = deps.loadCredentials()
    this.state = {
      paired,
      link: paired ? 'connecting' : 'unpaired',
      linkReason: null,
      machine: paired?.machine ?? null,
      live: [],
      sessions: {},
      currentKey: null,
    }
    if (paired) this.connect(paired)
  }

  // ── subscription (useSyncExternalStore) ──
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getState = (): AppState => this.state

  private set(patch: Partial<AppState>): void {
    this.state = { ...this.state, ...patch }
    for (const l of [...this.listeners]) l()
  }

  private patchSession(key: string, fn: (s: OpenSession) => OpenSession): void {
    const cur = this.state.sessions[key]
    if (!cur) return
    const next = fn(cur)
    if (next === cur) return
    this.set({ sessions: { ...this.state.sessions, [key]: next } })
  }

  private view(key: string, fn: (v: SessionView) => SessionView): void {
    this.patchSession(key, (s) => {
      const view = fn(s.view)
      return view === s.view ? s : { ...s, view }
    })
  }

  // ── pairing and the link ──
  /** A pairing finished: keep its credentials and stay on its (already resumed) link. */
  adoptPairing(creds: Credentials, link: LinkLike): void {
    this.deps.saveCredentials(creds)
    this.set({ paired: creds, machine: creds.machine })
    this.attach(link)
  }

  private connect(creds: Credentials): void {
    this.attach(this.deps.makeLink(creds))
  }

  private attach(link: LinkLike): void {
    this.detach()
    this.link = link
    this.linkOff = [
      link.onStatus((status) => {
        this.set({ link: status, linkReason: link.reason, machine: link.machine ?? this.state.machine })
        if (status === 'unpaired') this.forget(link.reason)
      }),
      link.onLive((live) => this.set({ live })),
      link.onOnline(() => void this.reopenAll()),
    ]
    this.set({ link: link.status, linkReason: link.reason, machine: link.machine ?? this.state.machine })
    link.start()
  }

  private detach(): void {
    for (const off of this.linkOff) off()
    this.linkOff = []
    for (const off of this.unsubs.values()) off()
    this.unsubs.clear()
    this.link?.stop()
    this.link = null
  }

  /** This phone is no longer paired: drop everything tied to that computer. */
  private forget(reason: string | null): void {
    this.detach()
    this.deps.saveCredentials(null)
    this.set({ paired: null, link: 'unpaired', linkReason: reason, machine: null, live: [], sessions: {}, currentKey: null })
  }

  /** Settings › Unpair: tell the computer, then forget it either way. */
  async unpair(): Promise<void> {
    try {
      await this.link?.call('POST', '/phone/forget', { timeoutMs: 5000 })
    } catch {
      // Offline: the computer still lists the phone until it's unpaired there.
    }
    this.forget(null)
  }

  get connected(): LinkLike {
    if (!this.link) throw new Error('Not paired with a computer.')
    return this.link
  }

  // ── sessions ──
  /** Open a conversation (or start one): it becomes the current chat. */
  async openSession(target: { sessionPath?: string; cwd?: string; mode?: WorkspaceMode; chatAgent?: ChatAgentId }): Promise<string> {
    const existing = target.sessionPath
      ? Object.values(this.state.sessions).find((s) => s.sessionPath === target.sessionPath)
      : undefined
    if (existing) {
      this.set({ currentKey: existing.key })
      return existing.key
    }
    const key = `k${++keySeq}`
    const open: OpenSession = {
      key,
      sessionId: null,
      sessionPath: target.sessionPath ?? null,
      cwd: target.cwd ?? '',
      mode: target.mode ?? 'code',
      ...(target.chatAgent ? { chatAgent: target.chatAgent } : {}),
      view: emptySession(''),
      opening: true,
      error: null,
    }
    this.set({ sessions: { ...this.state.sessions, [key]: open }, currentKey: key })
    await this.attachSession(key, true)
    return key
  }

  private async attachSession(key: string, withHistoryLoad: boolean): Promise<void> {
    const s = this.state.sessions[key]
    if (!s || !this.link) return
    try {
      const body: Record<string, unknown> = { mode: s.mode }
      if (s.cwd) body.cwd = s.cwd
      if (s.sessionPath) body.sessionPath = s.sessionPath
      if (s.chatAgent) body.chatAgent = s.chatAgent
      const opened = await this.link.call<PhoneOpenSessionResponse>('POST', '/phone/open', { body, timeoutMs: 60_000 })
      let history: HistoryEntry[] | null = null
      if (withHistoryLoad && opened.sessionPath) {
        const r = await this.link.call<{ history?: HistoryEntry[] }>('GET', '/history', { session: opened.sessionId, timeoutMs: 60_000 })
        history = r.history ?? []
      }
      const changed = this.state.sessions[key]?.sessionId !== opened.sessionId
      this.patchSession(key, (cur) => ({
        ...cur,
        sessionId: opened.sessionId,
        sessionPath: opened.sessionPath ?? cur.sessionPath,
        cwd: opened.cwd,
        opening: false,
        error: null,
        view: history ? withHistory({ ...cur.view, sessionId: opened.sessionId }, itemsFromHistory(history)) : { ...cur.view, sessionId: opened.sessionId },
      }))
      if (changed || !this.unsubs.has(key)) this.listen(key, opened.sessionId)
    } catch (err) {
      this.patchSession(key, (cur) => ({ ...cur, opening: false, error: err instanceof Error ? err.message : String(err) }))
    }
  }

  private listen(key: string, sessionId: string): void {
    this.unsubs.get(key)?.()
    const link = this.link
    if (!link) return
    this.unsubs.set(
      key,
      link.subscribe(sessionId, (type, data) => {
        if (type === 'session_gone') {
          this.unsubs.get(key)?.()
          this.unsubs.delete(key)
          this.patchSession(key, (cur) => ({ ...cur, sessionId: null }))
          if (this.state.sessions[key]?.sessionPath) void this.attachSession(key, false)
          return
        }
        this.view(key, (v) => reduceSession(v, { type, data }, this.now()))
        // A new conversation learns its file once it has one (for reopening later).
        if (type === 'ready' || type === 'session_reset') {
          const path = (data as { sessionPath?: unknown })?.sessionPath
          if (typeof path === 'string' && path) this.patchSession(key, (cur) => (cur.sessionPath === path ? cur : { ...cur, sessionPath: path }))
        }
      }),
    )
  }

  /** After every (re)connect the computer may have restarted: reopen by file. */
  private async reopenAll(): Promise<void> {
    await Promise.all(
      Object.values(this.state.sessions).map((s) => {
        if (!s.sessionPath && !s.sessionId) return Promise.resolve()
        this.patchSession(s.key, (cur) => ({ ...cur, opening: true }))
        return this.attachSession(s.key, false)
      }),
    )
  }

  /** Opening failed: try again (with its history). */
  retry(key: string): Promise<void> {
    this.patchSession(key, (cur) => ({ ...cur, opening: true, error: null }))
    return this.attachSession(key, true)
  }

  async closeSession(key: string): Promise<void> {
    const s = this.state.sessions[key]
    if (!s) return
    this.unsubs.get(key)?.()
    this.unsubs.delete(key)
    const { [key]: _gone, ...rest } = this.state.sessions
    this.set({ sessions: rest, currentKey: this.state.currentKey === key ? null : this.state.currentKey })
    if (s.sessionId) await this.link?.call('POST', '/phone/release', { body: { session: s.sessionId } }).catch(() => {})
  }

  setCurrent(key: string | null): void {
    this.set({ currentKey: key })
  }

  private sessionId(key: string): string {
    const id = this.state.sessions[key]?.sessionId
    if (!id) throw new Error('This conversation is still opening.')
    return id
  }

  /** A route in this session. */
  async callIn<T = unknown>(key: string, method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown, timeoutMs?: number): Promise<T> {
    return this.connected.call<T>(method, path, {
      session: this.sessionId(key),
      ...(body !== undefined ? { body } : {}),
      ...(timeoutMs !== undefined ? { timeoutMs } : {}),
    })
  }

  async send(key: string, text: string, attachments: Attachment[] = [], meta?: Record<string, unknown>): Promise<void> {
    const images = attachments.filter((a) => a.kind === 'image').map((a) => `data:${a.mediaType};base64,${a.data}`)
    const chips = attachments.filter((a) => a.kind !== 'image').map((a) => ({ kind: a.kind === 'video' ? ('video' as const) : ('file' as const), name: a.name }))
    this.view(key, (v) => addUserMessage(v, { text, images, attachments: chips }, this.now()))
    await this.callIn(key, 'POST', '/prompt', { text, attachments, ...(meta ? { meta } : {}) }, 60_000)
  }

  cancel(key: string): Promise<unknown> {
    return this.callIn(key, 'POST', '/cancel', { source: 'phone' })
  }

  async answer(key: string, promptId: string, answers: AskAnswers): Promise<void> {
    const before = this.state.sessions[key]?.view.items.find((it) => it.kind === 'ask' && it.prompt.id === promptId)
    this.view(key, (v) => answerAsk(v, promptId, answers))
    const after = this.state.sessions[key]?.view.items.find((it) => it.kind === 'ask' && it.prompt.id === promptId)
    if (after?.kind !== 'ask' || !after.sent || (before?.kind === 'ask' && before.sent)) return
    await this.callIn(key, 'POST', `/ask/${encodeURIComponent(promptId)}`, { action: 'answer', answers: after.answers })
  }

  async skipQuestion(key: string, promptId: string): Promise<void> {
    this.view(key, (v) => skipAsk(v, promptId))
    await this.callIn(key, 'POST', `/ask/${encodeURIComponent(promptId)}`, { action: 'cancel' })
  }

  /** A `!` command; the phone always confirms first (trusting commands stays a desktop setting). */
  async runShell(key: string, command: string, runId: string): Promise<void> {
    this.view(key, (v) => addShellRow(v, runId, command))
    try {
      await this.callIn(key, 'POST', '/shell/run', { id: runId, command, confirmed: true })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.view(key, (v) => failShellRow(v, runId, message))
      throw err
    }
  }

  /** Answer an MCP server's request for input (accept with the form's content, decline, or cancel). */
  async elicit(key: string, action: 'accept' | 'decline' | 'cancel', content?: Record<string, unknown>): Promise<void> {
    const id = this.state.sessions[key]?.view.mcpElicit?.id
    if (!id) return
    await this.callIn(key, 'POST', `/mcp/elicit/${encodeURIComponent(id)}`, { action, ...(content ? { content } : {}) })
    this.view(key, clearElicit)
  }

  /** The plan review's three answers, sent as the desktop sends them. */
  async planDecision(key: string, decision: 'accepted' | 'revise' | 'rejected', feedback = ''): Promise<void> {
    const review = this.state.sessions[key]?.view.planReview
    if (!review) return
    this.view(key, (v) => closePlanReview(v, decision))
    try {
      if (decision === 'accepted') {
        await this.callIn(key, 'POST', '/plan/accept', { planPath: review.planPath }, 60_000)
        // The route only accepts; the build starts with its own prompt, as the desktop sends it.
        try {
          await this.callIn(key, 'POST', '/prompt', { text: IMPLEMENT_PLAN_PROMPT, attachments: [] }, 60_000)
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err)
          throw Object.assign(new Error(`The plan was accepted, but GG couldn't start building it: ${reason}`), { accepted: true })
        }
      } else if (decision === 'revise') {
        const text = `The plan was not approved. Feedback from the user:\n\n${feedback}\n\nRevise the plan based on this feedback, then call exit_plan again for review.`
        await this.callIn(key, 'POST', '/prompt', { text, attachments: [], meta: { planRevision: true } }, 60_000)
      } else {
        await this.callIn(key, 'POST', '/prompt', { text: 'The plan was rejected and dismissed. Do not implement it. Wait for new instructions.', attachments: [] }, 60_000)
      }
    } catch (err) {
      // Still the user's to decide: put the review back (unless it was accepted).
      if (!(err as { accepted?: boolean }).accepted) this.view(key, (v) => ({ ...v, planReview: review }))
      throw err
    }
  }

  /** An app-wide route (projects, goals, progress) run in the computer's home session. */
  async home<T = unknown>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
    return this.connected.call<T>(method, path, body !== undefined ? { body } : {})
  }
}
