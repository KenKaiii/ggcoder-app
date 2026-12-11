// Push notifications on the phone: asking once, the push key the computer seals
// with, the APNs token the relay holds, the prefs the computer applies, and where
// a tapped notification leads. The platform and prefs are passed in (fakes in tests).
import { fromB64url, toB64url } from '../wire/bytes'
import type { PhonePushPrefs, PlayState, PushEnv } from '../wire/protocol'
import { openPush, type PushPayload } from '../wire/push-seal'
import type { AppStore } from './app'

export type NotifyAccess = 'undetermined' | 'granted' | 'denied' | 'restricted'

/** What Settings › Notifications holds. */
export interface NotifyPrefs {
  notify: boolean
  notifyDone: boolean
  notifyAsk: boolean
  notifySound: boolean
  /** The system prompt was shown once already (after the first pairing). */
  notifyAsked: boolean
}

export interface PushPlatform {
  status(): Promise<NotifyAccess>
  request(): Promise<NotifyAccess>
  register(): void
  unregister(): void
  environment(): PushEnv
  onToken(listener: (token: string) => void): () => void
  onTap(listener: (payload: string) => void): () => void
  pushKey(): string | undefined
  setPushKey(key: string): void
  clearPushKey(): void
}

export interface PushDeps {
  platform: PushPlatform
  random(n: number): Uint8Array
  prefs(): NotifyPrefs
  setPref<K extends keyof NotifyPrefs>(key: K, value: NotifyPrefs[K]): void
  onPrefs(listener: () => void): () => void
  log?(message: string): void
}

/** Where a tap leads: a thread (opened like a row in Home), or a Play channel's page. */
export type TapTarget =
  | { kind: 'session'; open: { sessionPath: string; cwd?: string; play?: { channelId: string; project: string | null } } }
  | { kind: 'channel'; id: string }

/** A tapped notification's payload: what the extension opened, else the sealed original. */
export function tapTarget(raw: string, key: Uint8Array | null, play: PlayState | null): TapTarget | null {
  let tap: { gg?: unknown; sealed?: unknown }
  try {
    tap = JSON.parse(raw) as typeof tap
  } catch {
    return null
  }
  let p: PushPayload | null = null
  if (typeof tap.gg === 'string') {
    try {
      p = JSON.parse(tap.gg) as PushPayload
    } catch {
      p = null
    }
  }
  if (!p && typeof tap.sealed === 'string' && key) p = openPush(key, tap.sealed)
  if (!p || p.v !== 1) return null
  const ch = typeof p.ch === 'string' && p.ch ? p.ch : null
  const cwd = typeof p.cwd === 'string' && p.cwd ? p.cwd : undefined
  if (typeof p.s === 'string' && p.s) {
    const channel = ch ? play?.channels.find((c) => c.id === ch) : undefined
    // A coder works in its project; the captain in the channel's own folder.
    const project = ch && cwd && cwd !== channel?.dir ? cwd : null
    return {
      kind: 'session',
      open: { sessionPath: p.s, ...(cwd ? { cwd } : {}), ...(ch ? { play: { channelId: ch, project } } : {}) },
    }
  }
  return ch ? { kind: 'channel', id: ch } : null
}

export class PushController {
  private access: NotifyAccess = 'undetermined'
  private accessListeners = new Set<() => void>()
  private token: string | null = null
  private wasOnline = false
  private offs: (() => void)[] = []

  constructor(
    private readonly store: AppStore,
    private readonly deps: PushDeps,
  ) {}

  get permission(): NotifyAccess {
    return this.access
  }

  onPermission(listener: () => void): () => void {
    this.accessListeners.add(listener)
    return () => this.accessListeners.delete(listener)
  }

  private setAccess(a: NotifyAccess): void {
    if (a === this.access) return
    this.access = a
    for (const l of [...this.accessListeners]) l()
  }

  start(): () => void {
    this.offs = [
      this.store.subscribe(() => {
        const online = this.store.getState().link === 'online'
        if (online && !this.wasOnline) void this.sync()
        this.wasOnline = online
      }),
      this.deps.platform.onToken((token) => {
        this.token = token
        if (this.on) this.store.setPush({ apns: token, env: this.deps.platform.environment() })
      }),
      this.deps.onPrefs(() => void this.sync()),
    ]
    void this.refresh()
    return () => {
      for (const off of this.offs.splice(0)) off()
    }
  }

  /** Taps, including the one the app was launched from. */
  onTap(listener: (target: TapTarget) => void): () => void {
    return this.deps.platform.onTap((raw) => {
      const target = tapTarget(raw, this.key(false), this.store.getState().play)
      if (target) listener(target)
    })
  }

  private get on(): boolean {
    return this.deps.prefs().notify && this.access === 'granted'
  }

  /** Where permission stands now (it can change in Settings). */
  async refresh(): Promise<NotifyAccess> {
    const a = await this.deps.platform.status().catch(() => this.access)
    const changed = a !== this.access
    this.setAccess(a)
    if (changed) await this.sync()
    return a
  }

  /** The system prompt, once, after the first pairing. */
  async askOnce(): Promise<void> {
    if (this.deps.prefs().notifyAsked) return
    this.deps.setPref('notifyAsked', true)
    await this.ask()
  }

  /** Shows the system prompt if it hasn't been answered; then pushes follow what was chosen. */
  async ask(): Promise<NotifyAccess> {
    const a = await this.deps.platform.request().catch(() => this.access)
    this.setAccess(a)
    await this.sync()
    return a
  }

  /** The push key, made on first need. Null when the Keychain can't hold it (unsigned builds). */
  private key(create: boolean): Uint8Array | null {
    try {
      const have = this.deps.platform.pushKey()
      const bytes = have ? fromB64url(have, 32) : null
      if (bytes || !create) return bytes
      const fresh = this.deps.random(32)
      this.deps.platform.setPushKey(toB64url(fresh))
      return fresh
    } catch (err) {
      this.deps.log?.(`push key: ${String(err)}`)
      return null
    }
  }

  /** Tells the computer (and the relay) what this phone wants now. Runs on every link and pref change. */
  async sync(): Promise<void> {
    const state = this.store.getState()
    if (!state.paired || this.store.inDemo) return
    const p = this.deps.prefs()
    const key = this.on ? this.key(true) : null
    const on = key !== null
    if (on) {
      this.deps.platform.register()
      if (this.token) this.store.setPush({ apns: this.token, env: this.deps.platform.environment() })
    } else {
      this.store.setPush(null)
    }
    if (state.link !== 'online') return
    const prefs: PhonePushPrefs = { enabled: on, done: p.notifyDone, ask: p.notifyAsk, sound: p.notifySound }
    try {
      await this.store.connected.call('POST', '/phone/push', { body: { key: key ? toB64url(key) : null, prefs }, timeoutMs: 10_000 })
    } catch (err) {
      // An older computer has no /phone/push: pushes stay off until it updates.
      this.deps.log?.(`push settings: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
}
