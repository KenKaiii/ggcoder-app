import { afterEach, describe, expect, test } from 'bun:test'
import { FakeComputer, random, tick, until } from '../test-support/fake-computer'
import { LinkError, PhoneLink, type Credentials, type LinkDeps } from './link'

const links: PhoneLink[] = []
afterEach(() => {
  for (const l of links.splice(0)) l.stop()
})

const timing = { backoffBaseMs: 5, backoffMaxMs: 20, handshakeMs: 500, requestMs: 1000, pairGraceMs: 60 }

async function paired(pc: FakeComputer): Promise<{ link: PhoneLink; creds: Credentials }> {
  const deps: LinkDeps = { socket: pc.socket, random, timing }
  const link = PhoneLink.pair(deps, pc.pairingPayload(), 'iPhone', 'ios')
  links.push(link)
  let creds: Credentials | null = null
  link.onPaired((c) => (creds = c))
  link.start()
  await until(() => link.status === 'online')
  return { link, creds: creds! }
}

describe('PhoneLink', () => {
  test('pairs, then carries on with its own device token', async () => {
    const pc = new FakeComputer()
    const { link, creds } = await paired(pc)
    expect(creds.machine.name).toBe('Test Mac')
    expect(creds.deviceId).toBe('phone1')
    expect(link.machine?.name).toBe('Test Mac')
    expect(pc.live().map((c) => c.token)).toEqual([creds.token])

    const again = PhoneLink.resume({ socket: pc.socket, random, timing }, creds)
    links.push(again)
    again.start()
    await until(() => again.status === 'online')
  })

  test('requests resolve with replies; call() throws the error text', async () => {
    const pc = new FakeComputer()
    const { link } = await paired(pc)
    expect(await link.request('GET', '/state', { session: 's1' })).toEqual({ status: 200, body: { path: '/state', session: 's1' } })
    pc.handler = (msg, reply) => {
      if (msg.t === 'req') reply({ t: 'res', id: msg.id, status: 403, body: { error: 'Not available from the phone.' } })
    }
    await expect(link.call('POST', '/auth/logout')).rejects.toMatchObject({ message: 'Not available from the phone.', status: 403 })
  })

  test('big replies arrive in chunks and are put back together', async () => {
    const pc = new FakeComputer()
    const { link } = await paired(pc)
    pc.handler = (msg, reply) => {
      if (msg.t === 'req') reply({ t: 'res', id: msg.id, status: 200, body: 'z'.repeat(1_500_000) })
    }
    const r = await link.request<string>('GET', '/history')
    expect(r.body.length).toBe(1_500_000)
  })

  test('events reach subscribers, and subscriptions return after the computer reconnects', async () => {
    const pc = new FakeComputer()
    const { link } = await paired(pc)
    const seen: string[] = []
    link.subscribe('s1', (type) => seen.push(type))
    await until(() => pc.received.some((m) => m.t === 'sub'))
    const client = pc.live()[0]!
    pc.send(client, { t: 'evt', session: 's1', type: 'ready', data: {} })
    pc.send(client, { t: 'evt', session: 's2', type: 'ignored', data: {} })
    await until(() => seen.length === 1)

    pc.setHost(false)
    await until(() => link.status === 'computer-offline')
    pc.received.length = 0
    pc.setHost(true)
    await until(() => link.status === 'online')
    await until(() => pc.received.some((m) => m.t === 'sub' && m.session === 's1'))
  })

  test('requests made while the computer is away go out when it returns', async () => {
    const pc = new FakeComputer()
    const { link } = await paired(pc)
    pc.setHost(false)
    await until(() => link.status === 'computer-offline')
    const reply = link.request('GET', '/projects')
    await tick(20)
    pc.setHost(true)
    expect((await reply).body).toEqual({ path: '/projects' })
  })

  test('a replayed message from the computer is ignored', async () => {
    const pc = new FakeComputer()
    const { link } = await paired(pc)
    let lives = 0
    link.onLive(() => lives++)
    const client = pc.live()[0]!
    pc.send(client, { t: 'live', sessions: [] })
    await until(() => lives === 1)
    client.sent -= 1
    pc.send(client, { t: 'live', sessions: [] })
    await tick(30)
    expect(lives).toBe(1)
  })

  test('reconnects after the socket drops', async () => {
    const pc = new FakeComputer()
    const { link } = await paired(pc)
    const c = pc.live()[0]!
    c.closed = true
    c.on.closed()
    expect(link.status).toBe('offline')
    await until(() => link.status === 'online')
    expect(pc.live()).toHaveLength(1)
  })

  test('unpairing on the computer ends the link for good', async () => {
    const pc = new FakeComputer()
    const { link } = await paired(pc)
    pc.send(pc.live()[0]!, { t: 'bye', reason: 'unpaired' })
    await until(() => link.status === 'unpaired')
    await expect(link.request('GET', '/state')).rejects.toBeInstanceOf(LinkError)
  })

  test('a revoked token or forgotten phone reads as unpaired', async () => {
    const pc = new FakeComputer()
    const { creds } = await paired(pc)
    pc.grants.clear()
    const revoked = PhoneLink.resume({ socket: pc.socket, random, timing }, creds)
    links.push(revoked)
    revoked.start()
    await until(() => revoked.status === 'unpaired')
    expect(revoked.reason).toBe('This phone is no longer paired.')

    const pc2 = new FakeComputer()
    const { creds: c2 } = await paired(pc2)
    pc2.phones.clear()
    const forgotten = PhoneLink.resume({ socket: pc2.socket, random, timing }, c2)
    links.push(forgotten)
    forgotten.start()
    await until(() => forgotten.status === 'unpaired')
    expect(forgotten.reason).toMatch(/no longer knows/)
  })

  test('a spent or wrong pairing code is refused', async () => {
    const pc = new FakeComputer()
    const payload = pc.pairingPayload()
    pc.pendingSecret = null
    const spent = PhoneLink.pair({ socket: pc.socket, random, timing }, payload, 'iPhone', 'ios')
    links.push(spent)
    spent.start()
    await until(() => spent.status === 'refused')
    expect(spent.reason).toMatch(/expired or was already used/)

    const pc2 = new FakeComputer()
    const p2 = pc2.pairingPayload()
    pc2.grants.clear()
    const unknown = PhoneLink.pair({ socket: pc2.socket, random, timing }, p2, 'iPhone', 'ios')
    links.push(unknown)
    unknown.start()
    await until(() => unknown.status === 'refused')
  })

  test('a pairing phone waits while the computer is still registering its code', async () => {
    const pc = new FakeComputer()
    const payload = pc.pairingPayload()
    const grants = new Set(pc.grants)
    pc.grants.clear()
    const link = PhoneLink.pair({ socket: pc.socket, random, timing: { ...timing, pairGraceMs: 2000 } }, payload, 'iPhone', 'ios')
    links.push(link)
    link.start()
    await tick(40)
    expect(link.status).not.toBe('refused')
    pc.grants = grants
    await until(() => link.status === 'online')
  })
})

describe('PhoneLink Play', () => {
  test('play pushes reach onPlay, and PATCH/PUT requests go out as sent', async () => {
    const pc = new FakeComputer()
    const { link } = await paired(pc)
    const states: unknown[] = []
    link.onPlay((s) => states.push(s))
    const state = { channels: [], requests: [] }
    pc.send(pc.live()[0]!, { t: 'play', state })
    await until(() => states.length === 1)
    expect(states[0]).toEqual(state)

    await link.call('PATCH', '/play/channels/web', { body: { name: 'site' } })
    await link.call('PUT', '/play/channels/web/about', { body: { folder: '/p', text: 'A site.' } })
    const methods = pc.received.flatMap((m) => (m.t === 'req' ? [`${m.method} ${m.path}`] : []))
    expect(methods).toEqual(['PATCH /play/channels/web', 'PUT /play/channels/web/about'])
  })
})

describe('push registration', () => {
  test('goes to the relay with the device token, again after every reconnect, and can be withdrawn', async () => {
    const pc = new FakeComputer()
    const { link, creds } = await paired(pc)
    link.setPush({ apns: 'ab'.repeat(32), env: 'sandbox' })
    link.setPush({ apns: 'ab'.repeat(32), env: 'sandbox' })
    await until(() => pc.pushRegs.length > 0)
    await tick()
    expect(pc.pushRegs).toEqual([{ token: creds.token, apns: 'ab'.repeat(32), env: 'sandbox' }])
    const c = pc.live()[0]!
    c.closed = true
    c.on.closed()
    await until(() => pc.pushRegs.length === 2)
    link.setPush(null)
    await until(() => pc.pushRegs.length === 3)
    expect(pc.pushRegs.at(-1)).toEqual({ token: creds.token, apns: null })
  })

  test('waits for the relay to accept the socket, and never registers a pairing token', async () => {
    const pc = new FakeComputer()
    const deps: LinkDeps = { socket: pc.socket, random, timing }
    const link = PhoneLink.pair(deps, pc.pairingPayload(), 'iPhone', 'ios')
    links.push(link)
    link.setPush({ apns: 'cd'.repeat(32), env: 'production' })
    let creds: Credentials | null = null
    link.onPaired((c) => (creds = c))
    link.start()
    await until(() => link.status === 'online')
    expect(pc.pushRegs).toEqual([{ token: creds!.token, apns: 'cd'.repeat(32), env: 'production' }])
    expect(pc.clients.filter((x) => x.closed && x.token === null)).toHaveLength(0)
  })
})

describe('coming back to the front', () => {
  // A retry that has backed off this far would keep the phone waiting most of a minute.
  const slow = { ...timing, backoffBaseMs: 60_000, backoffMaxMs: 60_000, wakeProbeMs: 60 }

  async function resumed(pc: FakeComputer) {
    const { link: pairing, creds } = await paired(pc)
    pairing.stop()
    let skew = 0
    const link = PhoneLink.resume({ socket: pc.socket, random, timing: slow, now: () => Date.now() + skew }, creds)
    links.push(link)
    const statuses: string[] = []
    link.onStatus((s) => statuses.push(s))
    link.start()
    await until(() => link.status === 'online')
    statuses.length = 0
    // The pairing link's own sockets don't count: only this link's.
    const before = pc.clients.length - 1
    return { link, creds, statuses, sleep: (ms: number) => (skew += ms), sockets: () => pc.clients.length - before }
  }

  test('a dropped link waiting out its backoff reconnects at once, and only once', async () => {
    const pc = new FakeComputer()
    const { link, sockets } = await resumed(pc)
    const c = pc.live()[0]!
    c.closed = true
    c.on.closed()
    await until(() => link.status === 'offline')
    await tick(30)
    expect(link.status).toBe('offline')
    const started = Date.now()
    link.wake()
    link.wake()
    await until(() => link.status === 'online', 500)
    expect(Date.now() - started).toBeLessThan(500)
    expect(sockets()).toBe(2)
  })

  test('a socket that went quiet while the app slept is replaced straight away, push registration and all', async () => {
    const pc = new FakeComputer()
    const { link, creds, sleep, sockets } = await resumed(pc)
    link.setPush({ apns: 'ab'.repeat(32), env: 'sandbox' })
    await until(() => pc.pushRegs.length === 1)
    // Asleep for a minute: the socket died without a word.
    pc.live()[0]!.closed = true
    sleep(60_000)
    link.wake()
    expect(link.status).toBe('connecting')
    await until(() => link.status === 'online', 500)
    expect(sockets()).toBe(2)
    await until(() => pc.pushRegs.length === 2)
    expect(pc.pushRegs.at(-1)).toEqual({ token: creds.token, apns: 'ab'.repeat(32), env: 'sandbox' })
  })

  test('a link that answers its ping is left alone', async () => {
    const pc = new FakeComputer()
    const { link, statuses, sockets } = await resumed(pc)
    link.wake()
    link.wake()
    await tick(slow.wakeProbeMs * 3)
    expect(link.status).toBe('online')
    expect(statuses).toEqual([])
    expect(sockets()).toBe(1)
    expect(await link.request('GET', '/state')).toMatchObject({ status: 200 })
  })

  test("a link heard from lately but silent now gets a short deadline, then a fresh socket", async () => {
    const pc = new FakeComputer()
    const { link, sockets } = await resumed(pc)
    pc.live()[0]!.closed = true
    link.wake()
    await tick(slow.wakeProbeMs / 2)
    expect(link.status).toBe('online')
    await until(() => sockets() === 2, 500)
    await until(() => link.status === 'online', 500)
    expect(sockets()).toBe(2)
  })

  test('a socket that closes right after the app wakes retries without backing off', async () => {
    const pc = new FakeComputer()
    const { link, sockets } = await resumed(pc)
    link.wake()
    const c = pc.live()[0]!
    c.closed = true
    c.on.closed()
    await until(() => link.status === 'online' && sockets() === 2, 500)
  })

  test('waking while the first connect is still under way leaves it be', async () => {
    const pc = new FakeComputer()
    const { link: pairing, creds } = await paired(pc)
    pairing.stop()
    const before = pc.clients.length
    const link = PhoneLink.resume({ socket: pc.socket, random, timing: slow }, creds)
    links.push(link)
    link.start()
    link.wake()
    await until(() => link.status === 'online')
    link.wake()
    await tick(slow.wakeProbeMs * 2)
    expect(pc.clients.length - before).toBe(1)
  })
})

test('host loss clears wake and handshake deadlines and isolates partial frames', async () => {
  const pc = new FakeComputer()
  const { link: pairing, creds } = await paired(pc)
  pairing.stop()
  const link = PhoneLink.resume({ socket: pc.socket, random, timing: { ...timing, handshakeMs: 60, wakeProbeMs: 50 } }, creds)
  links.push(link)
  link.start()
  await until(() => link.status === 'online')
  const c = pc.live()[0]!
  const chunk = (i: number, s: string) => c.on.message(JSON.stringify({ t: 'msg', d: { k: 'chunk', id: 'old', i, n: 2, s } }))
  chunk(0, '{"k":"reject",')
  link.wake()
  c.on.message('{"t":"host","up":true}')
  c.on.message('{"t":"host","up":false}')
  chunk(1, '"reason":"unknown_phone"}')
  await tick(100)
  expect(link.status).toBe('computer-offline')
  expect(pc.live()).toEqual([c])
  pc.setHost(true)
  await until(() => link.status === 'online')
})
