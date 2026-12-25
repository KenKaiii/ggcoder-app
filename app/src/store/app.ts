// The phone's whole state: the pairing, the link, the live session list, and
// the sessions it has open. Screens read it through `useApp`; actions talk to
// the computer through the link.
import type { Credentials, LinkStatus, Reply } from '../wire/link'
import type {
  ChatAgentId,
  HttpMethod,
  PhoneLiveSession,
  PhoneMachine,
  PhoneOpenSessionResponse,
  PlayChannel,
  PlayChannelState,
  PlayChannelUpdateInput,
  PlayCoderState,
  PlayRequest,
  PlayState,
  PlayWatch,
  VisualMedia,
  WorkspaceMode,
  PlayMemorySnapshot,
  PushEnv,
} from '../wire/protocol'
import { itemsFromHistory, type HistoryEntry } from './history'
import { answerLabel } from './ask-flow'
import { lateAnswerText } from './late-answer'
import { parseMemorySnapshot } from './play-memory'
import { fetchRecording, type MediaPart, type RecordingPlayer } from './media'
import { allWatch, folderName, projectWatchOf, type PlayAt } from './play'
import {
  addAnswerMessage,
  addUserMessage,
  answerAsk,
  reopenAsk,
  clearElicit,
  clearSending,
  closePlanReview,
  reduceSession,
  skipAsk,
  withHistory,
} from './session'
import { emptySession, type AskAnswers, type SessionView } from './types'
import { createCues, type Cue } from './cues'

/** The slice of PhoneLink the store uses (a fake in tests). */
export interface LinkLike {
  readonly status: LinkStatus
  readonly machine: PhoneMachine | null
  readonly reason: string | null
  start(): void
  stop(): void
  /** The app is back in front: check the link at once. Absent on the demo's pretend computer. */
  wake?(): void
  onStatus(cb: (s: LinkStatus) => void): () => void
  onLive(cb: (sessions: PhoneLiveSession[]) => void): () => void
  onPlay(cb: (state: PlayState) => void): () => void
  onOnline(cb: () => void): () => void
  request<T = unknown>(method: HttpMethod, path: string, opts?: { session?: string; body?: unknown; timeoutMs?: number }): Promise<Reply<T>>
  call<T = unknown>(method: HttpMethod, path: string, opts?: { session?: string; body?: unknown; timeoutMs?: number }): Promise<T>
  subscribe(session: string, cb: (type: string, data: unknown) => void): () => void
  /** Absent on the demo's pretend computer. */
  setPush?(reg: { apns: string; env: PushEnv } | null): void
}

export interface AppDeps {
  makeLink(creds: Credentials): LinkLike
  loadCredentials(): Credentials | null
  saveCredentials(creds: Credentials | null): void
  now?: () => number
  /** A run finished or something needs the user, seen while the app is open (in-app sounds). */
  cue?(kind: Cue): void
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
  /** The Play thread it is: its channel, and the coder's project (null: the captain). */
  play?: PlayAt
  view: SessionView
  /** Opening, or reopening after a reconnect. */
  opening: boolean
  error: string | null
}

export interface AppState {
  paired: Credentials | null
  link: LinkStatus | 'unpaired'
  linkReason: string | null
  /** The link has been up at least once since launch: a later wait is a reconnect. */
  linkedOnce: boolean
  machine: PhoneMachine | null
  live: PhoneLiveSession[]
  /** Play's channels, coders and open requests; null until the computer sends them. */
  play: PlayState | null
  /** Why Play couldn't load, until it does. */
  playError: string | null
  sessions: Record<string, OpenSession>
  currentKey: string | null
}

/** A new channel's draft: its name, projects, and any project's own watchers. */
export interface ChannelDraft {
  name: string
  folders: string[]
  /** Projects that don't watch both CI and PRs. */
  watches?: Record<string, PlayWatch>
}

const BOTH: PlayWatch = { ci: true, pr: true }
const reason = (e: unknown): string => (e instanceof Error ? e.message : String(e))

/** What the desktop sends with an accepted plan (gg-app/src/chat-title.ts). */
export const IMPLEMENT_PLAN_PROMPT = 'The plan has been approved. Implement it now, following each step in order.'

let keySeq = 0

/** Local images kept read: each is up to a few MB. */
const IMAGES_KEEP = 8

export class AppStore {
  /** Images replies showed lately, by session and path. */
  private images = new Map<string, Promise<string>>()
  private state: AppState
  private listeners = new Set<() => void>()
  private link: LinkLike | null = null
  private linkOff: (() => void)[] = []
  private opening = new Map<string, Promise<void>>()
  private unsubs = new Map<string, () => void>()
  private readonly now: () => number
  /** On the demo's pretend computer: nothing about it is saved. */
  private demo = false
  private pushReg: { apns: string; env: PushEnv } | null | undefined = undefined
  private readonly cues: ReturnType<typeof createCues>

  constructor(private readonly deps: AppDeps) {
    this.now = deps.now ?? (() => Date.now())
    this.cues = createCues({ now: this.now })
    const paired = deps.loadCredentials()
    this.state = {
      paired,
      link: paired ? 'connecting' : 'unpaired',
      linkReason: null,
      linkedOnce: false,
      machine: paired?.machine ?? null,
      live: [],
      play: null,
      playError: null,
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

  /** The demo: a pretend computer (Pair screen, development builds), kept only in memory. */
  startDemo(link: LinkLike): void {
    this.demo = true
    const machine = link.machine ?? { name: 'Demo', platform: 'demo' }
    const creds: Credentials = { v: 1, relay: 'demo', room: 'demo', hostKey: '', phoneSecret: '', deviceId: 'demo', token: 'demo', machine }
    this.set({ paired: creds, machine })
    this.attach(link)
  }

  get inDemo(): boolean {
    return this.demo
  }

  private connect(creds: Credentials): void {
    this.attach(this.deps.makeLink(creds))
  }

  private attach(link: LinkLike): void {
    this.detach()
    this.link = link
    this.linkOff = [
      link.onStatus((status) => {
        // A file can be reopened on the new host; never replay a sent create.
        if (this.state.link === 'online' && status !== 'online') {
          for (const key of this.opening.keys()) if (this.state.sessions[key]?.sessionPath) this.opening.delete(key)
        }
        this.set({ link: status, linkReason: link.reason, machine: link.machine ?? this.state.machine, ...(status === 'online' ? { linkedOnce: true } : {}) })
        if (status === 'unpaired') this.forget(link.reason)
      }),
      link.onLive((live) => {
        this.set({ live })
        this.cue(this.cues.live(live))
      }),
      link.onPlay((play) => {
        this.set({ play, playError: null })
        this.cue(this.cues.play(play))
      }),
      link.onOnline(() => void this.reopenAll()),
    ]
    this.set({ link: link.status, linkReason: link.reason, machine: link.machine ?? this.state.machine, linkedOnce: link.status === 'online' })
    if (this.pushReg !== undefined) link.setPush?.(this.pushReg)
    link.start()
  }

  private cue(kind: Cue | null): void {
    if (kind) this.deps.cue?.(kind)
  }

  /** This phone's APNs token for the relay (null withdraws it); kept for every later link. */
  setPush(reg: { apns: string; env: PushEnv } | null): void {
    this.pushReg = reg
    this.link?.setPush?.(reg)
  }

  private detach(): void {
    for (const off of this.linkOff) off()
    this.linkOff = []
    for (const off of this.unsubs.values()) off()
    this.unsubs.clear()
    this.opening.clear()
    this.images.clear()
    this.link?.stop()
    this.link = null
  }

  /** This phone is no longer paired: drop everything tied to that computer. */
  private forget(reason: string | null): void {
    this.detach()
    this.cues.reset()
    // Leaving the demo forgets nothing real: no pairing was saved for it.
    if (!this.demo) this.deps.saveCredentials(null)
    this.demo = false
    this.set({ paired: null, link: 'unpaired', linkReason: reason, linkedOnce: false, machine: null, live: [], play: null, playError: null, sessions: {}, currentKey: null })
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

  /** The app came back to the front: bring the link back now rather than when its timers notice. */
  wake(): void {
    this.link?.wake?.()
  }

  get connected(): LinkLike {
    if (!this.link) throw new Error('Not paired with a computer.')
    return this.link
  }

  // ── sessions ──
  /** Open a conversation (or start one): it becomes the current chat. */
  async openSession(target: { sessionPath?: string; cwd?: string; mode?: WorkspaceMode; chatAgent?: ChatAgentId; play?: PlayAt }): Promise<string> {
    const captainOf = target.play && !target.play.project ? target.play.channelId : null
    const existing = Object.values(this.state.sessions).find(
      (s) => (target.sessionPath && s.sessionPath === target.sessionPath) || (captainOf !== null && s.play?.channelId === captainOf && !s.play.project),
    )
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
      ...(target.play ? { play: target.play } : {}),
      view: emptySession(''),
      opening: true,
      error: null,
    }
    this.set({ sessions: { ...this.state.sessions, [key]: open }, currentKey: key })
    await this.attachSession(key, true)
    return key
  }

  private attachSession(key: string, withHistoryLoad: boolean): Promise<void> {
    const pending = this.opening.get(key)
    if (pending) return pending
    const s = this.state.sessions[key]
    const link = this.link
    if (!s || !link) return Promise.resolve()
    const current = (): boolean => this.opening.get(key) === task && this.link === link
    const task: Promise<void> = Promise.resolve().then(async () => {
      if (!current()) return
      const body: Record<string, unknown> = { mode: s.mode }
      if (s.cwd) body.cwd = s.cwd
      if (s.sessionPath) body.sessionPath = s.sessionPath
      if (s.chatAgent) body.chatAgent = s.chatAgent
      const opened = await link.call<PhoneOpenSessionResponse>('POST', '/phone/open', { body, timeoutMs: 60_000 })
      if (!current()) return
      let history: HistoryEntry[] | null = null
      if (withHistoryLoad && opened.sessionPath) {
        const r = await link.call<{ history?: HistoryEntry[] }>('GET', '/history', { session: opened.sessionId, timeoutMs: 60_000 })
        if (!current()) return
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
      if (current() && (changed || !this.unsubs.has(key))) this.listen(key, opened.sessionId)
    }).catch((err: unknown) => {
      if (current()) this.patchSession(key, (cur) => ({ ...cur, opening: false, error: err instanceof Error ? err.message : String(err) }))
    }).finally(() => {
      if (current()) this.opening.delete(key)
    })
    this.opening.set(key, task)
    return task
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
        return this.attachSession(s.key, !s.sessionId)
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
    this.opening.delete(key)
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
  async callIn<T = unknown>(key: string, method: HttpMethod, path: string, body?: unknown, timeoutMs?: number): Promise<T> {
    return this.connected.call<T>(method, path, {
      session: this.sessionId(key),
      ...(body !== undefined ? { body } : {}),
      ...(timeoutMs !== undefined ? { timeoutMs } : {}),
    })
  }

  /** A recording this session made: fetched into the phone's cache in parts, then played full screen. */
  async playRecording(key: string, video: VisualMedia, player: RecordingPlayer, onProgress: (done: number) => void): Promise<void> {
    const read = (path: string, offset: number, length: number) =>
      this.callIn<MediaPart>(key, 'GET', `/proofs/media-part?path=${encodeURIComponent(path)}&offset=${offset}&length=${length}`, undefined, 60_000)
    const name = await fetchRecording(read, video.path, player, onProgress)
    await player.play(name, video.label ?? video.path.split(/[/\\]/).pop() ?? 'Recording')
  }

  /** A local image a reply shows (`![](shot.png)`), read on the computer and downscaled there, as a data URL. */
  readImage(key: string, path: string): Promise<string> {
    const id = `${this.sessionId(key)}\n${path}`
    const known = this.images.get(id)
    if (known) return known
    const read = this.callIn<{ mediaType: string; data: string }>(key, 'GET', `/image?path=${encodeURIComponent(path)}`, undefined, 60_000).then(
      (r) => `data:${r.mediaType};base64,${r.data}`,
    )
    // A failed read is tried again next time the image is shown.
    read.catch(() => {
      if (this.images.get(id) === read) this.images.delete(id)
    })
    this.images.set(id, read)
    if (this.images.size > IMAGES_KEEP) this.images.delete(this.images.keys().next().value!)
    return read
  }

  async send(key: string, text: string, attachments: Attachment[] = [], meta?: Record<string, unknown>): Promise<void> {
    const images = attachments.filter((a) => a.kind === 'image').map((a) => `data:${a.mediaType};base64,${a.data}`)
    const chips = attachments.filter((a) => a.kind !== 'image').map((a) => ({ kind: a.kind === 'video' ? ('video' as const) : ('file' as const), name: a.name }))
    const at = this.now()
    this.view(key, (v) => addUserMessage(v, { text, images, attachments: chips, ...(meta?.kenSent === true ? { kenSent: true } : {}) }, at))
    try {
      await this.callIn(key, 'POST', '/prompt', { text, attachments, ...(meta ? { meta } : {}) }, 60_000)
    } catch (err) {
      this.view(key, (v) => clearSending(v, at))
      throw err
    }
  }

  /** More › New session: the computer starts this thread afresh in its project; its reset clears the chat. */
  async newSession(key: string): Promise<void> {
    await this.callIn(key, 'POST', '/new-session', {})
  }

  cancel(key: string): Promise<unknown> {
    return this.callIn(key, 'POST', '/cancel', { source: 'phone' })
  }

  async answer(key: string, promptId: string, answers: AskAnswers): Promise<void> {
    const before = this.state.sessions[key]?.view.items.find((it) => it.kind === 'ask' && it.prompt.id === promptId)
    this.view(key, (v) => answerAsk(v, promptId, answers))
    const after = this.state.sessions[key]?.view.items.find((it) => it.kind === 'ask' && it.prompt.id === promptId)
    if (after?.kind !== 'ask' || !after.sent || (before?.kind === 'ask' && before.sent)) return
    try {
      await this.callIn(key, 'POST', `/ask/${encodeURIComponent(promptId)}`, { action: 'answer', answers: after.answers })
    } catch (err) {
      this.view(key, (v) => reopenAsk(v, promptId, before?.kind === 'ask' ? before.answers : undefined))
      throw err
    }
  }

  async skipQuestion(key: string, promptId: string): Promise<void> {
    this.view(key, (v) => skipAsk(v, promptId))
    await this.callIn(key, 'POST', `/ask/${encodeURIComponent(promptId)}`, { action: 'cancel' })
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

  /** An app-wide route (Play's, or projects run in the computer's home session). */
  async home<T = unknown>(method: HttpMethod, path: string, body?: unknown): Promise<T> {
    return this.connected.call<T>(method, path, body !== undefined ? { body } : {})
  }

  // ── Play ──
  /** Load Play's state now (it's also pushed on every link and change). */
  async loadPlay(): Promise<void> {
    try {
      const play = await this.home<PlayState>('GET', '/play')
      this.set({ play, playError: null })
    } catch (err) {
      this.set({ playError: reason(err) })
    }
  }

  /** A channel's captain: its conversation, in the channel's folder. */
  openCaptain(channel: PlayChannelState): Promise<string> {
    return this.openSession({
      cwd: channel.dir,
      mode: 'code',
      ...(channel.leadSessionPath ? { sessionPath: channel.leadSessionPath } : {}),
      play: { channelId: channel.id, project: null },
    })
  }

  /** A project's coder: its job's session, in the project. */
  openCoder(channel: Pick<PlayChannelState, 'id'>, coder: Pick<PlayCoderState, 'project' | 'sessionPath'>): Promise<string> {
    if (!coder.sessionPath) return Promise.reject(new Error(`${folderName(coder.project)}'s job hasn't started yet.`))
    return this.openSession({ cwd: coder.project, mode: 'code', sessionPath: coder.sessionPath, play: { channelId: channel.id, project: coder.project } })
  }

  /** The New channel sheet: create it, then add its projects; `skipped` says which it couldn't take. */
  async createChannel(draft: ChannelDraft): Promise<{ channel: PlayChannel; skipped: string[] }> {
    const watches = draft.watches ?? {}
    const shape = { folders: draft.folders, watch: BOTH, projectWatch: watches }
    const across = allWatch(shape)
    const base: PlayWatch = { ci: across.ci !== false, pr: across.pr !== false }
    const { channel } = await this.home<{ channel: PlayChannel }>('POST', '/play/channels', { name: draft.name.trim() })
    if (!base.ci || !base.pr) await this.updateChannel(channel.id, { watch: base })
    const skipped: string[] = []
    for (const path of draft.folders) {
      const own = projectWatchOf(shape, path)
      const differs = own.ci !== base.ci || own.pr !== base.pr
      await this.addProject(channel.id, path, differs ? own : undefined).catch((e: unknown) => skipped.push(`${folderName(path)}: ${reason(e)}`))
    }
    return { channel, skipped }
  }

  /** Rename a channel, or turn its watchers (all projects', or one's) on or off. */
  async updateChannel(id: string, input: PlayChannelUpdateInput): Promise<PlayChannel> {
    const r = await this.home<{ channel: PlayChannel }>('PATCH', `/play/channels/${encodeURIComponent(id)}`, input)
    return r.channel
  }

  async removeChannel(id: string): Promise<void> {
    await this.home('DELETE', `/play/channels/${encodeURIComponent(id)}`)
  }

  async addProject(id: string, path: string, watch?: Partial<PlayWatch>): Promise<string[]> {
    const r = await this.home<{ folders: string[] }>('POST', `/play/channels/${encodeURIComponent(id)}/folders`, { path, ...(watch ? { watch } : {}) })
    return r.folders
  }

  async removeProject(id: string, path: string): Promise<string[]> {
    const r = await this.home<{ folders: string[] }>('DELETE', `/play/channels/${encodeURIComponent(id)}/folders`, { path })
    return r.folders
  }

  /** Write a project's description yourself. */
  async setAbout(id: string, folder: string, text: string): Promise<Record<string, string>> {
    const r = await this.home<{ about: Record<string, string> }>('PUT', `/play/channels/${encodeURIComponent(id)}/about`, { folder, text })
    return r.about
  }

  /** Read a project again; its new description arrives with the next Play state. */
  /** A captain's memory and the facts every captain reads (the Space's Memory tab). */
  async channelMemory(id: string): Promise<PlayMemorySnapshot> {
    const raw = await this.home<unknown>('GET', `/play/channels/${encodeURIComponent(id)}/memory`)
    const snapshot = parseMemorySnapshot(raw)
    if (!snapshot) throw new Error("Couldn't read this channel's memory.")
    return snapshot
  }

  /** Deletes one memory entry; the captain hears at its next turn. */
  async forgetMemory(id: string, memoryId: string): Promise<void> {
    await this.home('DELETE', `/play/channels/${encodeURIComponent(id)}/memory/${encodeURIComponent(memoryId)}`)
  }

  async refreshAbout(id: string, folder: string): Promise<void> {
    await this.home('POST', `/play/channels/${encodeURIComponent(id)}/about/refresh`, { folder })
  }

  /** Answer a captain's or coder's open question from the Needs-you sheet. */
  /** Answers a Play question. `key`: the thread it was answered in, which shows the answer as your message. */
  async answerRequest(request: Pick<PlayRequest, 'sessionId' | 'askId'> & { questions?: PlayRequest['questions'] }, answers: AskAnswers, key?: string): Promise<void> {
    await this.home('POST', '/play/answer', { sessionId: request.sessionId, askId: request.askId, answers })
    if (key && request.questions?.length) {
      const text = lateAnswerText(request.questions, answers)
      // Keep the wire text for queue matching; the bubble shows the labels the user picked.
      const reply = request.questions.map((q) => ({ question: q.question, answer: answerLabel(q, answers[q.id]) }))
      this.view(key, (v) => addAnswerMessage(v, text, this.now(), reply))
    }
  }
}
