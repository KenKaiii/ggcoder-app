import { afterEach, describe, expect, test } from 'bun:test'
import { FakeComputer, random, tick, until } from '../test-support/fake-computer'
import { PhoneLink, type Credentials, type LinkDeps } from '../wire/link'
import type { PlayState } from '../wire/protocol'
import { sealPush } from '../wire/push-seal'
import { AppStore } from './app'
import { PushController, tapTarget, type NotifyAccess, type NotifyPrefs, type PushPlatform } from './push'

const timing = { backoffBaseMs: 5, backoffMaxMs: 20, handshakeMs: 500, requestMs: 2000 }
const cleanup: (() => void)[] = []
afterEach(() => {
  for (const f of cleanup.splice(0)) f()
})

class FakePlatform implements PushPlatform {
  access: NotifyAccess = 'undetermined'
  answer: NotifyAccess = 'granted'
  asked = 0
  registered = 0
  key: string | undefined
  tokenListener: ((t: string) => void) | null = null
  tapListener: ((p: string) => void) | null = null
  status = async () => this.access
  request = async () => {
    this.asked++
    if (this.access === 'undetermined') this.access = this.answer
    return this.access
  }
  register = () => void this.registered++
  unregister = () => {}
  environment = () => 'sandbox' as const
  onToken = (l: (t: string) => void) => ((this.tokenListener = l), () => (this.tokenListener = null))
  onTap = (l: (p: string) => void) => ((this.tapListener = l), () => (this.tapListener = null))
  pushKey = () => this.key
  setPushKey = (k: string) => void (this.key = k)
  clearPushKey = () => void (this.key = undefined)
}

async function setup() {
  const pc = new FakeComputer()
  const deps: LinkDeps = { socket: pc.socket, random, timing }
  const pairing = PhoneLink.pair(deps, pc.pairingPayload(), 'iPhone', 'ios')
  let creds: Credentials | null = null
  pairing.onPaired((c) => (creds = c))
  pairing.start()
  await until(() => creds !== null)
  pairing.stop()
  const posted: unknown[] = []
  pc.handler = (msg, reply) => {
    if (msg.t !== 'req') return
    if (msg.path === '/phone/push') posted.push(msg.body)
    reply({ t: 'res', id: msg.id, status: 200, body: { ok: true } })
  }
  const store = new AppStore({ makeLink: (c) => PhoneLink.resume(deps, c), loadCredentials: () => creds, saveCredentials: () => {} })
  cleanup.push(() => void store.unpair().catch(() => {}))
  const platform = new FakePlatform()
  let prefs: NotifyPrefs = { notify: true, notifyDone: true, notifyAsk: false, notifySound: true, notifyAsked: false }
  const prefListeners = new Set<() => void>()
  const push = new PushController(store, {
    platform,
    random,
    prefs: () => prefs,
    setPref: (k, v) => {
      prefs = { ...prefs, [k]: v }
      for (const l of prefListeners) l()
    },
    onPrefs: (l) => (prefListeners.add(l), () => prefListeners.delete(l)),
  })
  cleanup.push(push.start())
  await until(() => store.getState().link === 'online')
  const setPrefs = (p: Partial<NotifyPrefs>) => {
    prefs = { ...prefs, ...p }
    for (const l of prefListeners) l()
  }
  return { pc, store, platform, push, posted, creds: creds!, setPrefs }
}

describe('push controller', () => {
  test('asks once after pairing; then the computer gets the key and prefs, the relay the token', async () => {
    const { pc, platform, push, posted, creds } = await setup()
    await push.askOnce()
    await push.askOnce()
    expect(platform.asked).toBe(1)
    expect(platform.registered).toBeGreaterThan(0)
    await until(() => posted.length > 0)
    expect(posted.at(-1)).toEqual({ key: platform.key, prefs: { enabled: true, done: true, ask: false, sound: true } })
    expect(platform.key).toMatch(/^[A-Za-z0-9_-]{43}$/)
    platform.tokenListener!('ef'.repeat(32))
    await until(() => pc.pushRegs.length > 0)
    expect(pc.pushRegs.at(-1)).toEqual({ token: creds.token, apns: 'ef'.repeat(32), env: 'sandbox' })
  })

  test('turning notifications off sends a null key and withdraws the token; a refused prompt does too', async () => {
    const { pc, platform, push, posted, setPrefs } = await setup()
    await push.ask()
    platform.tokenListener!('ef'.repeat(32))
    setPrefs({ notify: false })
    await until(() => (posted.at(-1) as { key: unknown } | undefined)?.key === null)
    expect(posted.at(-1)).toMatchObject({ key: null, prefs: { enabled: false } })
    await until(() => pc.pushRegs.at(-1)?.apns === null)

    const other = await setup()
    other.platform.answer = 'denied'
    await other.push.ask()
    await tick(20)
    expect(other.posted.at(-1)).toMatchObject({ key: null, prefs: { enabled: false } })
    expect(other.platform.key).toBeUndefined()
  })

  test('keeps the same key across syncs and posts again on every reconnect', async () => {
    const { pc, platform, push, posted } = await setup()
    await push.ask()
    const key = platform.key
    const before = posted.length
    const c = pc.live()[0]!
    c.closed = true
    c.on.closed()
    await until(() => posted.length > before)
    expect((posted.at(-1) as { key: string }).key).toBe(key!)
  })
})

describe('tapTarget', () => {
  const key = new Uint8Array(32).fill(3)
  const play = { channels: [{ id: 'web', dir: '/play/web' }], requests: [] } as unknown as PlayState

  test("opens the extension's payload as a thread", () => {
    const gg = JSON.stringify({ v: 1, k: 'done', t: 'app', b: 'Finished', s: '/s/1.jsonl', cwd: '/work/app' })
    expect(tapTarget(JSON.stringify({ gg }), null, null)).toEqual({ kind: 'session', open: { sessionPath: '/s/1.jsonl', cwd: '/work/app' } })
  })

  test('falls back to opening the sealed push itself', () => {
    const sealed = sealPush(key, { v: 1, k: 'ask', t: 'Website', b: 'q', s: '/s/2.jsonl', ch: 'web', cwd: '/work/site' }, new Uint8Array(12))
    expect(tapTarget(JSON.stringify({ sealed }), key, play)).toEqual({
      kind: 'session',
      open: { sessionPath: '/s/2.jsonl', cwd: '/work/site', play: { channelId: 'web', project: '/work/site' } },
    })
    expect(tapTarget(JSON.stringify({ sealed }), new Uint8Array(32), play)).toBeNull()
  })

  test("a captain's thread is the channel's own folder; no thread at all opens the channel page", () => {
    const captain = JSON.stringify({ v: 1, k: 'ask', t: 'W', b: 'q', s: '/s/c.jsonl', ch: 'web', cwd: '/play/web' })
    expect(tapTarget(JSON.stringify({ gg: captain }), null, play)).toMatchObject({ open: { play: { channelId: 'web', project: null } } })
    const channelOnly = JSON.stringify({ v: 1, k: 'ask', t: 'W', b: 'q', ch: 'web' })
    expect(tapTarget(JSON.stringify({ gg: channelOnly }), null, play)).toEqual({ kind: 'channel', id: 'web' })
    expect(tapTarget('not json', key, play)).toBeNull()
    expect(tapTarget(JSON.stringify({ gg: JSON.stringify({ v: 2 }) }), key, play)).toBeNull()
  })
})
