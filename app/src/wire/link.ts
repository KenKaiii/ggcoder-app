// The phone's encrypted link to its computer, through the relay. One link
// holds one relay socket at a time and reconnects on its own: every new
// socket authenticates with the device token, then redoes the handshake.
import { fromB64url, fromBase64, toB64url, utf8Decode } from './bytes'
import {
  keyPairFromSecret,
  newKeyPair,
  openBox,
  pairingDerivations,
  phoneOpenKey,
  phoneSessionKeys,
  seal,
  type KeyPair,
  type Random,
  type SessionKeys,
} from './crypto'
import { Reassembler, splitFrame } from './frames'
import type {
  ClientToRelay,
  HostToPhone,
  HttpMethod,
  PhoneFrame,
  PhoneLiveSession,
  PhoneMachine,
  PhoneOpen,
  PhonePairingPayload,
  PhoneToHostBody,
  PhoneWelcome,
  PlayState,
  PushEnv,
  RelayToClient,
} from './protocol'

/** What the phone keeps (in the Keychain) to reach its computer again. */
export interface Credentials {
  v: 1
  relay: string
  room: string
  /** The computer's static X25519 key, base64url. */
  hostKey: string
  /** This phone's static X25519 secret, base64url. */
  phoneSecret: string
  deviceId: string
  token: string
  machine: PhoneMachine
}

export interface LinkSocket {
  send(text: string): void
  close(): void
}

export type SocketFactory = (
  url: string,
  on: { open(): void; message(text: string): void; closed(): void },
) => LinkSocket

export interface LinkDeps {
  socket: SocketFactory
  random: Random
  now?: () => number
  log?: (message: string) => void
  /** Overridable in tests. */
  timing?: Partial<typeof TIMING>
}

export const TIMING = {
  pingMs: 25_000,
  deadMs: 70_000,
  handshakeMs: 15_000,
  requestMs: 30_000,
  backoffBaseMs: 1000,
  backoffMaxMs: 30_000,
  /** Back in front, a socket that may still be up gets this long to answer a ping. */
  wakeProbeMs: 2500,
  /** Heard nothing for longer than this (a ping and its pong were missed): the app slept and the socket is stale. */
  wakeQuietMs: 30_000,
  /** How long a pairing phone keeps trying while the computer registers its code. */
  pairGraceMs: 20_000,
}

export type LinkStatus =
  /** Reaching the relay, or shaking hands with the computer. */
  | 'connecting'
  | 'online'
  /** The relay is reachable but the computer isn't connected to it. */
  | 'computer-offline'
  /** The relay can't be reached; retrying. */
  | 'offline'
  /** This phone isn't paired with the computer any more. */
  | 'unpaired'
  /** A pairing attempt was refused (expired or invalid code). */
  | 'refused'

export interface Reply<T = unknown> {
  status: number
  body: T
}

export class LinkError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

type Mode =
  | { kind: 'resume'; creds: Credentials }
  | { kind: 'pair'; payload: PhonePairingPayload; name: string; platform: string; phone: KeyPair }

interface Pending {
  resolve: (r: Reply) => void
  reject: (e: Error) => void
  timer: ReturnType<typeof setTimeout>
  frame: PhoneToHostBody
  sent: boolean
}

export function backoff(attempt: number, base: number, max: number, random: () => number): number {
  const b = Math.min(max, base * 2 ** Math.min(attempt, 6))
  return Math.round(b / 2 + random() * (b / 2))
}

export class PhoneLink {
  status: LinkStatus = 'connecting'
  machine: PhoneMachine | null = null
  version: string | null = null
  /** Why a pairing was refused, or why this phone is no longer paired. */
  reason: string | null = null

  private socket: LinkSocket | null = null
  private keys: SessionKeys | null = null
  private eph: KeyPair | null = null
  private sentQ = 0
  private heardQ = 0
  private nextId = 1
  private attempt = 0
  private stopped = true
  private lastHeard = 0
  private chunks = new Reassembler()
  private pending = new Map<number, Pending>()
  private subs = new Map<string, Set<(type: string, data: unknown) => void>>()
  private statusListeners = new Set<(s: LinkStatus) => void>()
  private liveListeners = new Set<(sessions: PhoneLiveSession[]) => void>()
  private playListeners = new Set<(state: PlayState) => void>()
  private onlineListeners = new Set<() => void>()
  private pairedListeners = new Set<(c: Credentials) => void>()
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private pingTimer: ReturnType<typeof setInterval> | null = null
  private handshakeTimer: ReturnType<typeof setTimeout> | null = null
  private probeTimer: ReturnType<typeof setTimeout> | null = null
  /** When the current socket was made, and whether it has opened. */
  private socketAt = 0
  private socketOpen = false
  /** Relay messages heard so far: a wake probe is answered once this moves. */
  private heardCount = 0
  /** The app just came back: the next lost socket retries at once instead of backing off. */
  private retryNow = false
  private readonly t: typeof TIMING
  private readonly now: () => number
  private startedAt = 0
  /** The relay accepted this socket's token: relay-level frames (push registration) may go now. */
  private relayAuthed = false
  /** This phone's APNs token for the relay; null withdraws it; undefined: never set. */
  private pushReg: { apns: string; env: PushEnv } | null | undefined = undefined

  constructor(
    private readonly deps: LinkDeps,
    private mode: Mode,
  ) {
    this.t = { ...TIMING, ...deps.timing }
    this.now = deps.now ?? (() => Date.now())
  }

  static resume(deps: LinkDeps, creds: Credentials): PhoneLink {
    return new PhoneLink(deps, { kind: 'resume', creds })
  }

  static pair(deps: LinkDeps, payload: PhonePairingPayload, name: string, platform: string): PhoneLink {
    return new PhoneLink(deps, { kind: 'pair', payload, name, platform, phone: newKeyPair(deps.random) })
  }

  // ── listeners ──
  onStatus(cb: (s: LinkStatus) => void): () => void {
    this.statusListeners.add(cb)
    return () => this.statusListeners.delete(cb)
  }
  onLive(cb: (sessions: PhoneLiveSession[]) => void): () => void {
    this.liveListeners.add(cb)
    return () => this.liveListeners.delete(cb)
  }
  /** Play's state: on every link, then whenever it changes. */
  onPlay(cb: (state: PlayState) => void): () => void {
    this.playListeners.add(cb)
    return () => this.playListeners.delete(cb)
  }
  /** Each completed handshake (first connect, and every reconnect). */
  onOnline(cb: () => void): () => void {
    this.onlineListeners.add(cb)
    return () => this.onlineListeners.delete(cb)
  }
  onPaired(cb: (c: Credentials) => void): () => void {
    this.pairedListeners.add(cb)
    return () => this.pairedListeners.delete(cb)
  }

  private setStatus(s: LinkStatus): void {
    if (this.status === s) return
    this.status = s
    for (const cb of [...this.statusListeners]) cb(s)
  }

  // ── lifecycle ──
  start(): void {
    if (!this.stopped) return
    this.stopped = false
    this.startedAt = this.now()
    this.connect()
  }

  stop(): void {
    this.stopped = true
    this.clearTimers()
    this.drop()
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer)
      p.reject(new LinkError('Disconnected.', 0))
      this.pending.delete(id)
    }
  }

  private clearTimers(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer)
    if (this.pingTimer) clearInterval(this.pingTimer)
    if (this.handshakeTimer) clearTimeout(this.handshakeTimer)
    if (this.probeTimer) clearTimeout(this.probeTimer)
    this.retryTimer = this.pingTimer = this.handshakeTimer = this.probeTimer = null
  }

  /**
   * The app is back in front. iOS froze it meanwhile, so the socket may be dead without a word and the
   * retry may have backed off for many seconds: check the link now instead of on the next ping or retry.
   */
  wake(): void {
    if (this.stopped) return
    this.attempt = 0
    const s = this.socket
    if (!s) {
      this.retryNow = true
      if (this.retryTimer) clearTimeout(this.retryTimer)
      this.connect()
      return
    }
    if (this.probeTimer) return
    const now = this.now()
    if (!this.socketOpen) {
      // A connect started moments ago is left to finish; one from before the app slept never will.
      if (now - this.socketAt < this.t.wakeProbeMs) return
      return this.reconnectNow('a connect from before the app slept never opened')
    }
    if (now - this.lastHeard > this.t.wakeQuietMs) return this.reconnectNow('relay link went quiet while the app slept')
    this.retryNow = true
    const heard = this.heardCount
    this.raw({ t: 'ping' })
    this.probeTimer = setTimeout(() => {
      this.probeTimer = null
      if (this.socket !== s) return
      if (this.heardCount > heard) {
        this.retryNow = false
        return
      }
      this.reconnectNow('relay link did not answer after the app woke')
    }, this.t.wakeProbeMs)
  }

  private reconnectNow(why: string): void {
    this.deps.log?.(`${why}; reconnecting`)
    this.drop()
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.retryNow = true
    this.connect()
  }

  private resetHost(): void {
    if (this.handshakeTimer) clearTimeout(this.handshakeTimer)
    if (this.probeTimer) clearTimeout(this.probeTimer)
    this.handshakeTimer = this.probeTimer = null
    this.keys = null
    this.eph = null
    this.chunks = new Reassembler()
  }

  private drop(): void {
    this.resetHost()
    if (this.pingTimer) clearInterval(this.pingTimer)
    this.pingTimer = null
    const s = this.socket
    this.socket = null
    this.relayAuthed = false
    if (s) {
      try {
        s.close()
      } catch {
        /* already closed */
      }
    }
  }

  private get relayUrl(): string {
    const m = this.mode
    const relay = m.kind === 'resume' ? m.creds.relay : m.payload.relay
    const room = m.kind === 'resume' ? m.creds.room : m.payload.room
    return `${relay.replace(/\/+$/, '')}/v1/rooms/${room}/client`
  }

  private get token(): string {
    const m = this.mode
    if (m.kind === 'resume') return m.creds.token
    return pairingDerivations(fromB64url(m.payload.secret, 32)!).relayToken
  }

  private connect(): void {
    this.retryTimer = null
    this.relayAuthed = false
    if (this.stopped) return
    if (this.status === 'online') this.setStatus('connecting')
    this.socketAt = this.now()
    this.socketOpen = false
    let socket: LinkSocket | null = null
    const isCurrent = () => socket !== null && this.socket === socket
    try {
      socket = this.deps.socket(this.relayUrl, {
        open: () => {
          if (!isCurrent()) return
          this.socketOpen = true
          this.lastHeard = this.now()
          this.raw({ t: 'auth', token: this.token })
        },
        message: (text) => {
          if (!isCurrent()) return
          this.lastHeard = this.now()
          this.heardCount++
          this.onRelay(text)
        },
        closed: () => {
          if (!isCurrent()) return
          this.socket = null
          this.drop()
          this.lost()
        },
      })
      this.socket = socket
    } catch (err) {
      this.deps.log?.(`relay connect failed: ${String(err)}`)
      this.lost()
      return
    }
    if (this.pingTimer) clearInterval(this.pingTimer)
    this.pingTimer = setInterval(() => {
      if (this.now() - this.lastHeard > this.t.deadMs) {
        this.deps.log?.('relay link went quiet; reconnecting')
        this.drop()
        this.lost()
        return
      }
      this.raw({ t: 'ping' })
    }, this.t.pingMs)
  }

  /** The socket is gone: retry with backoff unless the link is finished. */
  private lost(): void {
    if (this.stopped || this.retryTimer) return
    if (this.status === 'unpaired' || this.status === 'refused') return
    if (this.status === 'online' || this.status === 'connecting') this.setStatus('offline')
    const wait = this.retryNow ? 0 : backoff(this.attempt++, this.t.backoffBaseMs, this.t.backoffMaxMs, Math.random)
    this.retryNow = false
    this.retryTimer = setTimeout(() => this.connect(), wait)
  }

  private finish(status: 'unpaired' | 'refused', reason: string): void {
    this.reason = reason
    this.setStatus(status)
    this.stop()
  }

  private raw(frame: ClientToRelay): void {
    try {
      this.socket?.send(JSON.stringify(frame))
    } catch (err) {
      this.deps.log?.(`relay send failed: ${String(err)}`)
    }
  }

  private sendFrame(frame: PhoneFrame): void {
    const id = () => toB64url(this.deps.random(12))
    for (const piece of splitFrame(frame, id)) this.raw({ t: 'msg', d: piece })
  }

  // ── relay frames ──
  private onRelay(text: string): void {
    let f: RelayToClient
    try {
      f = JSON.parse(text) as RelayToClient
    } catch {
      return
    }
    switch (f.t) {
      case 'ready':
      case 'host':
        this.resetHost()
        this.retryNow = false
        if (f.t === 'ready') {
          this.relayAuthed = true
          this.sendPush()
        }
        if (f.t === 'ready' ? f.host : f.up) this.handshake()
        else this.setStatus('computer-offline')
        return
      case 'msg':
        return this.onFrame(f.d)
      case 'error':
        return this.onRelayError(f.code, f.message)
      default:
        return
    }
  }

  private onRelayError(code: string, message: string): void {
    if (code === 'no_host') {
      this.resetHost()
      this.retryNow = false
      this.setStatus('computer-offline')
      return
    }
    if (code === 'unauthorized' || code === 'kicked') {
      if (this.mode.kind === 'pair') {
        // The computer may still be registering the code with the relay.
        const fresh = this.now() - this.startedAt < this.t.pairGraceMs && this.now() < this.mode.payload.exp
        if (code === 'unauthorized' && !fresh) this.finish('refused', 'That code has expired or was already used.')
        else if (code === 'unauthorized') {
          this.drop()
          this.lost()
        }
        return
      }
      // The relay's own words ("access revoked") are for logs, not for the screen.
      this.deps.log?.(`relay error ${code}: ${message}`)
      this.finish('unpaired', 'This phone is no longer paired.')
      return
    }
    this.deps.log?.(`relay error ${code}: ${message}`)
  }

  // ── handshake ──
  private handshake(): void {
    this.setStatus('connecting')
    this.sentQ = 0
    this.heardQ = 0
    const m = this.mode
    const phone = m.kind === 'resume' ? keyPairFromSecret(fromB64url(m.creds.phoneSecret, 32)!) : m.phone
    const hostKey = fromB64url(m.kind === 'resume' ? m.creds.hostKey : m.payload.key, 32)!
    const eph = newKeyPair(this.deps.random)
    this.eph = eph
    const hello: PhoneOpen =
      m.kind === 'resume'
        ? { t: 'resume' }
        : {
            t: 'pair',
            proof: pairingDerivations(fromB64url(m.payload.secret, 32)!).proof,
            name: m.name,
            platform: m.platform,
          }
    this.sendFrame({
      k: 'open',
      pub: toB64url(phone.pub),
      eph: toB64url(eph.pub),
      box: seal(phoneOpenKey(phone, eph, hostKey), 'open', hello, this.deps.random(24)),
    })
    this.handshakeTimer = setTimeout(() => {
      if (this.keys) return
      this.deps.log?.('handshake timed out; reconnecting')
      this.drop()
      this.lost()
    }, this.t.handshakeMs)
  }

  private onFrame(frame: PhoneFrame): void {
    if (!frame || typeof frame !== 'object') return
    if (frame.k === 'chunk') {
      const whole = this.chunks.push(frame, this.now())
      if (whole) this.onFrame(whole)
      return
    }
    if (frame.k === 'reject') {
      if (frame.reason === 'unknown_phone') return this.finish('unpaired', 'The computer no longer knows this phone.')
      if (frame.reason === 'pairing_expired') return this.finish('refused', 'That code has expired or was already used.')
      if (frame.reason === 'bad_proof') return this.finish('refused', "That code doesn't match the computer.")
      this.drop()
      this.lost()
      return
    }
    if (frame.k === 'accept') return this.onAccept(frame.eph, frame.box)
    if (frame.k === 'box' && this.keys) this.onBox(frame.box)
  }

  private onAccept(ephText: string, box: { n: string; c: string }): void {
    const eph = this.eph
    const hostEph = fromB64url(ephText, 32)
    if (!eph || !hostEph || this.keys) return
    const m = this.mode
    const phone = m.kind === 'resume' ? keyPairFromSecret(fromB64url(m.creds.phoneSecret, 32)!) : m.phone
    const hostKey = fromB64url(m.kind === 'resume' ? m.creds.hostKey : m.payload.key, 32)!
    const keys = phoneSessionKeys(phone, eph, hostKey, hostEph)
    const welcome = openBox<PhoneWelcome>(keys.h2c, 'h2c', box)
    if (!welcome || welcome.t !== 'welcome') {
      this.deps.log?.('the computer sent an unreadable welcome')
      this.drop()
      this.lost()
      return
    }
    if (this.handshakeTimer) clearTimeout(this.handshakeTimer)
    this.handshakeTimer = null
    this.machine = welcome.machine
    this.version = welcome.version
    if (m.kind === 'pair') {
      if (!welcome.device) return this.finish('refused', 'The computer did not finish pairing.')
      const creds: Credentials = {
        v: 1,
        relay: m.payload.relay,
        room: m.payload.room,
        hostKey: m.payload.key,
        phoneSecret: toB64url(phone.secret),
        deviceId: welcome.device.id,
        token: welcome.device.token,
        machine: welcome.machine,
      }
      // The pairing token is revoked now; carry on with the device token.
      this.mode = { kind: 'resume', creds }
      for (const cb of [...this.pairedListeners]) cb(creds)
      this.drop()
      this.attempt = 0
      this.retryTimer = setTimeout(() => this.connect(), 0)
      return
    }
    this.keys = keys
    this.attempt = 0
    this.retryNow = false
    this.setStatus('online')
    for (const session of this.subs.keys()) this.post({ t: 'sub', session })
    for (const p of this.pending.values()) {
      if (!p.sent) {
        p.sent = true
        this.post(p.frame)
      }
    }
    for (const cb of [...this.onlineListeners]) cb()
  }

  private post(body: PhoneToHostBody): void {
    if (!this.keys) return
    this.sendFrame({ k: 'box', box: seal(this.keys.c2h, 'c2h', { ...body, q: ++this.sentQ }, this.deps.random(24)) })
  }

  private onBox(box: { n: string; c: string }): void {
    const msg = openBox<HostToPhone>(this.keys!.h2c, 'h2c', box)
    if (!msg || typeof msg.q !== 'number' || msg.q <= this.heardQ) return
    this.heardQ = msg.q
    switch (msg.t) {
      case 'res': {
        const p = this.pending.get(msg.id)
        if (!p) return
        clearTimeout(p.timer)
        this.pending.delete(msg.id)
        p.resolve({ status: msg.status, body: msg.body })
        return
      }
      case 'evt':
        for (const cb of [...(this.subs.get(msg.session) ?? [])]) cb(msg.type, msg.data)
        return
      case 'live':
        for (const cb of [...this.liveListeners]) cb(msg.sessions)
        return
      case 'play':
        for (const cb of [...this.playListeners]) cb(msg.state)
        return
      case 'bye':
        return this.finish('unpaired', 'This phone was unpaired on the computer.')
      default:
        return
    }
  }

  private sendPush(): void {
    // A pairing token is spent in moments: the device token registers once it's in use.
    if (!this.relayAuthed || this.mode.kind !== 'resume' || this.pushReg === undefined) return
    this.raw(this.pushReg ? { t: 'push', apns: this.pushReg.apns, env: this.pushReg.env } : { t: 'push', apns: null })
  }

  /** Hands the relay this phone's APNs token (null withdraws it), now and after every reconnect. */
  setPush(reg: { apns: string; env: PushEnv } | null): void {
    const same = reg === this.pushReg || (reg && this.pushReg && reg.apns === this.pushReg.apns && reg.env === this.pushReg.env)
    this.pushReg = reg
    if (!same) this.sendPush()
  }

  // ── public calls ──
  /** One daemon route on the computer. Waits for the link while it reconnects. */
  request<T = unknown>(
    method: HttpMethod,
    path: string,
    opts: { session?: string; body?: unknown; timeoutMs?: number } = {},
  ): Promise<Reply<T>> {
    if (this.status === 'unpaired' || this.status === 'refused' || this.stopped) {
      return Promise.reject(new LinkError(this.reason ?? 'Not connected to your computer.', 0))
    }
    const id = this.nextId++
    const frame: PhoneToHostBody = {
      t: 'req',
      id,
      method,
      path,
      ...(opts.session !== undefined ? { session: opts.session } : {}),
      ...(opts.body !== undefined ? { body: opts.body } : {}),
    }
    return new Promise<Reply<T>>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new LinkError('Your computer took too long to answer.', 0))
      }, opts.timeoutMs ?? this.t.requestMs)
      const sent = this.keys !== null
      this.pending.set(id, { resolve: resolve as (r: Reply) => void, reject, timer, frame, sent })
      if (sent) this.post(frame)
    })
  }

  /** Like request, but throws on a non-2xx reply with its error message. */
  async call<T = unknown>(
    method: HttpMethod,
    path: string,
    opts: { session?: string; body?: unknown; timeoutMs?: number } = {},
  ): Promise<T> {
    const r = await this.request<T>(method, path, opts)
    if (r.status >= 200 && r.status < 300) return r.body
    const body = r.body as { error?: unknown; message?: unknown } | null
    const message =
      (typeof body?.error === 'string' && body.error) ||
      (typeof body?.message === 'string' && body.message) ||
      `Request failed (${r.status}).`
    throw new LinkError(message, r.status)
  }

  /** A session's event stream; `ready` comes first after every (re)connect. */
  subscribe(session: string, cb: (type: string, data: unknown) => void): () => void {
    let set = this.subs.get(session)
    const first = !set
    if (!set) this.subs.set(session, (set = new Set()))
    set.add(cb)
    if (first) this.post({ t: 'sub', session })
    return () => {
      const s = this.subs.get(session)
      if (!s?.delete(cb) || s.size > 0) return
      this.subs.delete(session)
      this.post({ t: 'unsub', session })
    }
  }
}

/** The payload inside a desktop pairing link or pasted code; throws a readable error. */
export function parsePairing(input: string, now: number): PhonePairingPayload {
  const trimmed = input.trim()
  const m = /^ggcoder:\/\/pair\?d=([A-Za-z0-9_-]+)$/.exec(trimmed) ?? /^([A-Za-z0-9_-]{40,})$/.exec(trimmed)
  if (!m) throw new Error("That isn't a GG Coder pairing code.")
  let p: PhonePairingPayload
  try {
    const bytes = fromBase64(m[1]!)
    if (!bytes) throw new Error('bad base64')
    p = JSON.parse(utf8Decode(bytes)) as PhonePairingPayload
  } catch {
    throw new Error('That pairing code is damaged.')
  }
  const relayOk = typeof p.relay === 'string' && /^wss?:\/\/[^\s/?#]+(\/[^\s?#]*)?$/.test(p.relay)
  if (
    p?.v !== 1 ||
    !relayOk ||
    typeof p.room !== 'string' ||
    !/^[0-9a-f]{32}$/.test(p.room) ||
    !fromB64url(p.key, 32) ||
    !fromB64url(p.secret, 32) ||
    typeof p.exp !== 'number'
  ) {
    throw new Error("That isn't a code this app understands.")
  }
  if (p.exp <= now) throw new Error('That pairing code has expired.')
  return { ...p, name: typeof p.name === 'string' && p.name ? p.name.slice(0, 64) : 'Computer' }
}
