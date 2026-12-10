// The demo's computer: answers the phone's routes from sample threads and streams a reply to
// whatever you send, so every screen can be seen without pairing. Nothing leaves the phone.
import type { LinkLike } from '../store/app'
import { LinkError, type LinkStatus, type Reply } from '../wire/link'
import type { HttpMethod, PhoneLiveSession, PhoneOpenSessionResponse, PlayState } from '../wire/protocol'
import { demoPicture } from './picture'
import { APP, APP_PATH, CAPTAIN_PATH, CHANNEL_DIR, DEMO_MACHINE, SITE, SITE_ASK, SITE_PATH, demoHistory, demoLive, demoPlay, demoReply } from './threads'

type Listener = (type: string, data: unknown) => void

export interface DemoClock {
  now(): number
  later(ms: number, fn: () => void): void
}

const realClock: DemoClock = { now: () => Date.now(), later: (ms, fn) => void setTimeout(fn, ms) }

const SESSIONS: Record<string, { path: string | null; cwd: string }> = {
  'demo:captain': { path: CAPTAIN_PATH, cwd: CHANNEL_DIR },
  'demo:app': { path: APP_PATH, cwd: APP },
  'demo:site': { path: SITE_PATH, cwd: SITE },
}

const MODELS = [
  { id: 'claude-opus-4-5', name: 'Claude Opus 4.5', provider: 'anthropic' },
  { id: 'claude-sonnet-4-5', name: 'Claude Sonnet 4.5', provider: 'anthropic' },
  { id: 'gpt-5.2', name: 'GPT-5.2', provider: 'openai' },
]

export class DemoLink implements LinkLike {
  readonly status: LinkStatus = 'online'
  readonly machine = DEMO_MACHINE
  readonly reason = null
  private siteAsking = true
  private newSessions = 0
  private subs = new Map<string, Set<Listener>>()
  private playListeners = new Set<(s: PlayState) => void>()
  private liveListeners = new Set<(s: PhoneLiveSession[]) => void>()
  private stopped = false
  private readonly pictures = new Map<string, string>()

  constructor(private readonly clock: DemoClock = realClock) {}

  start(): void {
    this.stopped = false
    this.clock.later(0, () => this.push())
  }

  stop(): void {
    this.stopped = true
    this.subs.clear()
  }

  onStatus(): () => void {
    return () => {}
  }

  onOnline(): () => void {
    return () => {}
  }

  onLive(cb: (sessions: PhoneLiveSession[]) => void): () => void {
    this.liveListeners.add(cb)
    return () => this.liveListeners.delete(cb)
  }

  onPlay(cb: (state: PlayState) => void): () => void {
    this.playListeners.add(cb)
    return () => this.playListeners.delete(cb)
  }

  private push(): void {
    if (this.stopped) return
    const play = demoPlay(this.clock.now(), this.siteAsking)
    for (const cb of this.playListeners) cb(play)
    const live = demoLive(this.siteAsking)
    for (const cb of this.liveListeners) cb(live)
  }

  async call<T = unknown>(method: HttpMethod, path: string, opts: { session?: string; body?: unknown } = {}): Promise<T> {
    const r = await this.request<T>(method, path, opts)
    if (r.status >= 400) throw new LinkError((r.body as { error?: string })?.error ?? `HTTP ${r.status}`, r.status)
    return r.body
  }

  async request<T = unknown>(method: HttpMethod, path: string, opts: { session?: string; body?: unknown } = {}): Promise<Reply<T>> {
    const ok = (body: unknown): Reply<T> => ({ status: 200, body: body as T })
    const body = (opts.body ?? {}) as Record<string, unknown>
    const route = path.split('?')[0]!
    const query = new URLSearchParams(path.includes('?') ? path.slice(path.indexOf('?') + 1) : '')
    switch (`${method} ${route}`) {
      case 'POST /phone/open': {
        const wanted = typeof body.sessionPath === 'string' ? body.sessionPath : null
        const known = Object.entries(SESSIONS).find(([, s]) => s.path !== null && s.path === wanted)
        const id = known ? known[0] : `demo:new${++this.newSessions}`
        if (!known) SESSIONS[id] = { path: null, cwd: typeof body.cwd === 'string' ? body.cwd : APP }
        const s = SESSIONS[id]!
        return ok({ sessionId: id, sessionPath: s.path, cwd: s.cwd } satisfies PhoneOpenSessionResponse)
      }
      case 'POST /phone/release':
      case 'POST /phone/forget':
        return ok({ ok: true })
      case 'GET /history':
        return ok({ history: demoHistory(SESSIONS[opts.session ?? '']?.path ?? null, this.clock.now()) })
      case 'GET /play':
        return ok(demoPlay(this.clock.now(), this.siteAsking))
      case 'GET /projects':
        return ok({ projects: [APP, SITE, '/Users/demo/code/handbook'].map((p) => ({ name: p.split('/').pop(), path: p, lastActiveDisplay: 'today' })) })
      case 'GET /models':
        return ok({ models: MODELS })
      case 'GET /commands':
        return ok({ commands: [{ name: 'compact', description: 'Summarise the conversation so far' }, { name: 'review', description: 'Review the changes' }] })
      case 'GET /files':
        return ok({ files: ['src/auth/login.ts', 'src/auth/login.test.ts', 'src/App.tsx'].filter((f) => f.includes(query.get('q') ?? '')).map((f) => ({ path: f, name: f.split('/').pop() })) })
      case 'GET /image':
        // Like the real link, the answer comes later: drawing a picture mustn't hold up the row that asked.
        await new Promise<void>((done) => setTimeout(done, 0))
        return ok({ mediaType: 'image/png', data: this.picture(query.get('path') ?? '') })
      case 'GET /proofs/media-part':
        // The demo's recordings are made up, so the card says where a real one plays.
        return { status: 404, body: { error: 'The demo has no recordings to play' } as T }
      case 'GET /pr-status':
        return ok({ title: 'Fix the login error message', state: 'OPEN', head: 'fix/login-error', base: 'main' })
      case 'POST /prompt':
        this.reply(opts.session ?? '', typeof body.text === 'string' ? body.text : '')
        return ok({ ok: true })
      case 'POST /cancel':
        this.emit(opts.session ?? '', 'run_stopped', { source: 'phone' })
        this.emit(opts.session ?? '', 'run_end', {})
        return ok({ ok: true })
      case 'POST /new-session':
        this.emit(opts.session ?? '', 'session_reset', {})
        return ok({ ok: true })
      case 'POST /play/answer':
        this.answered()
        return ok({ ok: true })
    }
    if (method === 'GET' && /^\/play\/channels\/[^/]+\/memory$/.test(route)) {
      const at = (daysAgo: number) => new Date(this.clock.now() - daysAgo * 86_400_000).toISOString()
      return ok({
        channel: [
          { id: 'm1', text: 'Ship behind a feature flag first.', kind: 'rule', createdAt: at(20), confirmedAt: at(3) },
          { id: 'm2', text: 'The pricing page shows Free, Pro and Team.', kind: 'decision', createdAt: at(9), confirmedAt: at(9) },
          { id: 'm3', text: 'Login errors come from setError running after the redirect.', kind: 'lesson', createdAt: at(40), confirmedAt: at(40) },
        ],
        shared: [{ id: 's1', text: 'Your name is Ken. You work in Sydney time.', kind: 'fact', createdAt: at(60), confirmedAt: at(2) }],
        channelMax: 40,
        sharedMax: 20,
      })
    }
    if (method === 'POST' && route.startsWith('/ask/')) {
      if (opts.session === 'demo:site') this.answered()
      return ok({ ok: true })
    }
    // Everything else (models, settings, channel edits) just says yes.
    return ok({ ok: true })
  }

  subscribe(session: string, cb: Listener): () => void {
    let set = this.subs.get(session)
    if (!set) this.subs.set(session, (set = new Set()))
    set.add(cb)
    const s = SESSIONS[session]
    this.clock.later(0, () =>
      cb('ready', {
        running: false,
        provider: 'anthropic',
        model: 'claude-opus-4-5',
        cwd: s?.cwd ?? APP,
        sessionPath: s?.path ?? null,
        mode: 'code',
        thinkingLevel: 'high',
        supportedThinkingLevels: ['low', 'medium', 'high'],
        contextWindow: 200_000,
        contextTokens: 48_000,
        gitBranch: session === 'demo:app' ? 'fix/login-error' : 'main',
        isGitRepo: true,
        ...(session === 'demo:site' && this.siteAsking ? { openAsks: [SITE_ASK.id], openAskPrompts: [SITE_ASK] } : {}),
      }),
    )
    return () => set.delete(cb)
  }

  private emit(session: string, type: string, data: unknown): void {
    for (const cb of this.subs.get(session) ?? []) cb(type, data)
  }

  /** The site coder's question was answered: its thread and Play move on. */
  private answered(): void {
    if (!this.siteAsking) return
    this.siteAsking = false
    this.push()
    this.reply('demo:site', 'Free, Pro and Team')
  }

  /** A canned run: a tool call, then a reply streamed a few words at a time. */
  private reply(session: string, text: string): void {
    const words = demoReply(text).match(/\S+\s*/g) ?? []
    let t = 0
    const step = (ms: number, fn: () => void) => {
      t += ms
      this.clock.later(t, () => !this.stopped && fn())
    }
    step(150, () => this.emit(session, 'run_start', {}))
    step(500, () => this.emit(session, 'tool_call_start', { toolCallId: `demo-${t}`, name: 'read', args: { path: 'src/App.tsx' } }))
    const id = `demo-${t}`
    step(700, () => this.emit(session, 'tool_call_end', { toolCallId: id, isError: false, result: 'export function App() { … }' }))
    let offset = 0
    for (let i = 0; i < words.length; i += 3) {
      const chunk = words.slice(i, i + 3).join('')
      const at = offset
      offset += chunk.length
      step(90, () => this.emit(session, 'text_delta', { text: chunk, offset: at }))
    }
    step(200, () => this.emit(session, 'turn_end', { usage: { inputTokens: 52_000, outputTokens: 180 } }))
    step(50, () => this.emit(session, 'run_end', {}))
  }

  /** A screenshot or poster: the same path always gets the same picture. */
  private picture(path: string): string {
    const known = this.pictures.get(path)
    if (known) return known
    let h = 0
    for (const ch of path) h = (h * 31 + ch.charCodeAt(0)) >>> 0
    const hues: [number, number, number][][] = [
      [[70, 110, 190], [150, 90, 170]],
      [[40, 140, 130], [70, 90, 170]],
      [[190, 110, 70], [170, 70, 110]],
    ]
    const [from, to] = hues[h % hues.length]!
    // Screenshot-sized, so cards show captures at the width real ones fill.
    const data = demoPicture(640, 400, from!, to!)
    this.pictures.set(path, data)
    return data
  }
}
