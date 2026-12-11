// An in-memory relay and computer that speak the real wire format, for tests.
import { randomBytes } from 'node:crypto'
import { fromB64url, toB64url } from '../wire/bytes'
import {
  hostOpenKey,
  hostSessionKeys,
  newKeyPair,
  openBox,
  pairingDerivations,
  seal,
  tokenHash,
  type KeyPair,
  type SessionKeys,
} from '../wire/crypto'
import { Reassembler, splitFrame } from '../wire/frames'
import type { LinkSocket, SocketFactory } from '../wire/link'
import type { PhoneFrame, PhonePairingPayload, PhoneToHost } from '../wire/protocol'

export const random = (n: number) => new Uint8Array(randomBytes(n))

type Handler = (msg: PhoneToHost, reply: (body: Record<string, unknown>) => void) => void

interface Client {
  id: string
  on: { open(): void; message(text: string): void; closed(): void }
  token: string | null
  keys: SessionKeys | null
  pub: string | null
  heard: number
  sent: number
  chunks: Reassembler
  closed: boolean
}

export class FakeComputer {
  readonly hostKey: KeyPair = newKeyPair(random)
  readonly room = 'ab'.repeat(16)
  readonly relay = 'wss://relay.test'
  hostUp = true
  grants = new Set<string>()
  phones = new Map<string, { id: string; token: string }>()
  pendingSecret: Uint8Array | null = null
  clients: Client[] = []
  handler: Handler = (msg, reply) => {
    if (msg.t === 'req') reply({ t: 'res', id: msg.id, status: 200, body: { path: msg.path, session: msg.session } })
  }
  received: PhoneToHost[] = []
  /** Push registrations the relay got, by the token they came with. */
  pushRegs: { token: string; apns: string | null; env?: string }[] = []
  private seq = 0

  pairingPayload(exp = Date.now() + 300_000): PhonePairingPayload {
    this.pendingSecret = random(32)
    const { relayToken } = pairingDerivations(this.pendingSecret)
    this.grants.add(tokenHash(relayToken))
    return { v: 1, relay: this.relay, room: this.room, key: toB64url(this.hostKey.pub), secret: toB64url(this.pendingSecret), name: 'Test Mac', exp }
  }

  socket: SocketFactory = (url, on): LinkSocket => {
    if (!url.startsWith(`${this.relay}/v1/rooms/${this.room}/client`)) throw new Error(`unexpected url ${url}`)
    const c: Client = { id: `c${++this.seq}`, on, token: null, keys: null, pub: null, heard: 0, sent: 0, chunks: new Reassembler(), closed: false }
    this.clients.push(c)
    queueMicrotask(() => !c.closed && on.open())
    return {
      send: (text) => queueMicrotask(() => !c.closed && this.fromClient(c, JSON.parse(text))),
      close: () => {
        c.closed = true
      },
    }
  }

  private toClient(c: Client, frame: unknown): void {
    if (c.closed) return
    const text = JSON.stringify(frame)
    queueMicrotask(() => !c.closed && c.on.message(text))
  }

  kick(c: Client, code = 'kicked'): void {
    this.toClient(c, { t: 'error', code, message: 'access revoked' })
    queueMicrotask(() => {
      c.closed = true
      c.on.closed()
    })
  }

  /** The computer drops off the relay and comes back. */
  setHost(up: boolean): void {
    this.hostUp = up
    for (const c of this.live()) {
      c.keys = null
      this.toClient(c, { t: 'host', up })
    }
  }

  live(): Client[] {
    return this.clients.filter((c) => !c.closed && c.token !== null)
  }

  private fromClient(c: Client, f: { t: string; token?: string; d?: PhoneFrame; apns?: string | null; env?: string }): void {
    if (f.t === 'ping') return this.toClient(c, { t: 'pong' })
    if (f.t === 'push') {
      if (!c.token) return this.kick(c, 'unauthorized')
      this.pushRegs.push({ token: c.token, apns: f.apns ?? null, ...(f.env ? { env: f.env } : {}) })
      return
    }
    if (f.t === 'auth') {
      if (!f.token || !this.grants.has(tokenHash(f.token))) return this.kick(c, 'unauthorized')
      c.token = f.token
      return this.toClient(c, { t: 'ready', host: this.hostUp })
    }
    if (f.t !== 'msg' || !c.token) return
    if (!this.hostUp) return this.toClient(c, { t: 'error', code: 'no_host', message: 'offline' })
    this.onFrame(c, f.d!)
  }

  send(c: Client, body: Record<string, unknown>): void {
    if (!c.keys) return
    const frame: PhoneFrame = { k: 'box', box: seal(c.keys.h2c, 'h2c', { ...body, q: ++c.sent }, random(24)) }
    for (const piece of splitFrame(frame, () => toB64url(random(8)))) this.toClient(c, { t: 'msg', d: piece })
  }

  private onFrame(c: Client, frame: PhoneFrame): void {
    if (frame.k === 'chunk') {
      const whole = c.chunks.push(frame, Date.now())
      if (whole) this.onFrame(c, whole)
      return
    }
    if (frame.k === 'open') {
      const pub = fromB64url(frame.pub, 32)!
      const eph = fromB64url(frame.eph, 32)!
      const hello = openBox<{ t: string; proof?: string }>(hostOpenKey(this.hostKey, pub, eph), 'open', frame.box)
      if (!hello) return this.toClient(c, { t: 'msg', d: { k: 'reject', reason: 'bad_box' } })
      let device: { id: string; token: string } | undefined
      if (hello.t === 'resume') {
        if (!this.phones.has(frame.pub)) return this.toClient(c, { t: 'msg', d: { k: 'reject', reason: 'unknown_phone' } })
      } else {
        const secret = this.pendingSecret
        if (!secret) return this.toClient(c, { t: 'msg', d: { k: 'reject', reason: 'pairing_expired' } })
        if (hello.proof !== pairingDerivations(secret).proof) return this.toClient(c, { t: 'msg', d: { k: 'reject', reason: 'bad_proof' } })
        this.pendingSecret = null
        device = { id: `phone${this.phones.size + 1}`, token: toB64url(random(32)) }
        this.phones.set(frame.pub, device)
        this.grants = new Set([...this.phones.values()].map((p) => tokenHash(p.token)))
      }
      const hostEph = newKeyPair(random)
      c.keys = hostSessionKeys(this.hostKey, hostEph, pub, eph)
      c.pub = frame.pub
      c.heard = 0
      c.sent = 0
      const welcome = { t: 'welcome', machine: { name: 'Test Mac', platform: 'darwin' }, version: '1.2.3', ...(device ? { device } : {}) }
      this.toClient(c, { t: 'msg', d: { k: 'accept', eph: toB64url(hostEph.pub), box: seal(c.keys.h2c, 'h2c', welcome, random(24)) } })
      // Spent pairing token: the relay drops the link that used it.
      if (device) for (const other of this.live()) if (!this.grants.has(tokenHash(other.token!))) this.kick(other)
      return
    }
    if (frame.k === 'box' && c.keys) {
      const msg = openBox<PhoneToHost>(c.keys.c2h, 'c2h', frame.box)
      if (!msg || msg.q <= c.heard) return
      c.heard = msg.q
      this.received.push(msg)
      this.handler(msg, (body) => this.send(c, body))
    }
  }
}

export const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))

export async function until(cond: () => boolean, ms = 2000): Promise<void> {
  const end = Date.now() + ms
  while (!cond()) {
    if (Date.now() > end) throw new Error('timed out waiting')
    await tick(5)
  }
}
