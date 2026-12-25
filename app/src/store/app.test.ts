import { afterEach, describe, expect, test } from 'bun:test'
import { FakeComputer, random, until } from '../test-support/fake-computer'
import { PhoneLink, type Credentials, type LinkDeps } from '../wire/link'
import { AppStore } from './app'
import { channel } from '../test-support/play-fixtures'

const timing = { backoffBaseMs: 5, backoffMaxMs: 20, handshakeMs: 500, requestMs: 2000, wakeProbeMs: 50 }
const stores: AppStore[] = []
afterEach(() => {
  for (const s of stores.splice(0)) void s.unpair().catch(() => {})
})

async function setup() {
  const pc = new FakeComputer()
  const deps: LinkDeps = { socket: pc.socket, random, timing }
  const pairing = PhoneLink.pair(deps, pc.pairingPayload(), 'iPhone', 'ios')
  let creds: Credentials | null = null
  pairing.onPaired((c) => (creds = c))
  pairing.start()
  await until(() => creds !== null)
  pairing.stop()
  let saved: Credentials | null = creds
  const opened: string[] = []
  const imageReads: string[] = []
  let sessionNo = 1
  pc.handler = (msg, reply) => {
    if (msg.t === 'sub') {
      const client = pc.live().at(-1)!
      pc.send(client, { t: 'evt', session: msg.session, type: 'ready', data: { running: false, sessionPath: '/s/a.jsonl', model: 'opus' } })
      return
    }
    if (msg.t !== 'req') return
    if (msg.path === '/phone/open') {
      opened.push(JSON.stringify(msg.body))
      return reply({ t: 'res', id: msg.id, status: 200, body: { sessionId: `sid${sessionNo}`, sessionPath: '/s/a.jsonl', cwd: '/p' } })
    }
    if (msg.path.startsWith('/image?')) {
      imageReads.push(msg.path)
      if (msg.path.includes('missing')) return reply({ t: 'res', id: msg.id, status: 404, body: { error: 'no such file: missing.png' } })
      return reply({ t: 'res', id: msg.id, status: 200, body: { mediaType: 'image/png', data: 'iVBORw0K' } })
    }
    if (msg.path === '/history') {
      return reply({ t: 'res', id: msg.id, status: 200, body: { history: [{ role: 'user', text: 'earlier' }, { role: 'assistant', text: 'reply' }] } })
    }
    reply({ t: 'res', id: msg.id, status: 200, body: { ok: true } })
  }
  const cues: string[] = []
  const store = new AppStore({
    makeLink: (c) => PhoneLink.resume(deps, c),
    loadCredentials: () => saved,
    saveCredentials: (c) => (saved = c),
    cue: (kind) => cues.push(kind),
  })
  stores.push(store)
  await until(() => store.getState().link === 'online')
  return { pc, store, opened, imageReads, cues, saved: () => saved, bump: () => sessionNo++ }
}

describe('AppStore', () => {
  test("reads a reply's local image once, through the session", async () => {
    const { store, imageReads } = await setup()
    const key = await store.openSession({ sessionPath: '/s/a.jsonl', cwd: '/p' })
    expect(await store.readImage(key, 'out/shot 1.png')).toBe('data:image/png;base64,iVBORw0K')
    expect(await store.readImage(key, 'out/shot 1.png')).toBe('data:image/png;base64,iVBORw0K')
    expect(imageReads).toEqual(['/image?path=out%2Fshot%201.png'])
    await expect(store.readImage(key, 'missing.png')).rejects.toThrow('no such file')
    await expect(store.readImage(key, 'missing.png')).rejects.toThrow()
    expect(imageReads).toHaveLength(3)
  })

  test('opens a conversation with its history, then follows its events', async () => {
    const { store, pc } = await setup()
    const key = await store.openSession({ sessionPath: '/s/a.jsonl', cwd: '/p' })
    const s = () => store.getState().sessions[key]!
    expect(s().sessionId).toBe('sid1')
    await until(() => s().view.state?.model === 'opus')
    expect(s().view.items.map((i) => i.kind)).toEqual(['user', 'assistant'])
    pc.send(pc.live().at(-1)!, { t: 'evt', session: 'sid1', type: 'text_delta', data: { text: 'live!' } })
    await until(() => s().view.items.length === 3)
    expect(store.getState().currentKey).toBe(key)
    expect(await store.openSession({ sessionPath: '/s/a.jsonl' })).toBe(key)
  })

  test('going back home leaves the chat but keeps its session to come back to', async () => {
    const { store, pc } = await setup()
    const key = await store.openSession({ sessionPath: '/s/a.jsonl', cwd: '/p' })
    pc.received.length = 0
    store.setCurrent(null)
    expect(store.getState().currentKey).toBe(null)
    expect(store.getState().sessions[key]?.sessionId).toBe('sid1')
    expect(pc.received.some((m) => m.t === 'req' && m.path === '/phone/release')).toBe(false)
    expect(await store.openSession({ sessionPath: '/s/a.jsonl' })).toBe(key)
    expect(store.getState().currentKey).toBe(key)
  })

  test('sends prompts, answers questions and stops runs in its session', async () => {
    const { store, pc } = await setup()
    const key = await store.openSession({ cwd: '/p' })
    await store.send(key, 'make it faster', [{ kind: 'image', name: 'a.jpg', mediaType: 'image/jpeg', data: 'AAAA' }])
    const prompt = pc.received.find((m) => m.t === 'req' && m.path === '/prompt')
    expect(prompt).toMatchObject({ session: 'sid1', body: { text: 'make it faster' } })
    const user = store.getState().sessions[key]!.view.items.filter((i) => i.kind === 'user').at(-1)
    expect(user).toMatchObject({ text: 'make it faster', images: ['data:image/jpeg;base64,AAAA'] })

    pc.send(pc.live().at(-1)!, { t: 'evt', session: 'sid1', type: 'ask_user', data: { id: 'q1', questions: [{ id: 'a', question: 'A?', kind: 'text' }] } })
    await until(() => store.getState().sessions[key]!.view.items.some((i) => i.kind === 'ask'))
    await store.answer(key, 'q1', { a: 'yes' })
    expect(pc.received.find((m) => m.t === 'req' && m.path === '/ask/q1')).toMatchObject({ body: { action: 'answer', answers: { a: 'yes' } } })

    await store.cancel(key)
    expect(pc.received.find((m) => m.t === 'req' && m.path === '/cancel')).toMatchObject({ body: { source: 'phone' } })

    await store.newSession(key)
    expect(pc.received.find((m) => m.t === 'req' && m.path === '/new-session')).toMatchObject({ session: 'sid1' })
    pc.send(pc.live().at(-1)!, { t: 'evt', session: 'sid1', type: 'session_reset', data: { sessionPath: '/s/b.jsonl' } })
    await until(() => store.getState().sessions[key]!.view.items.length === 0)
    expect(store.getState().sessions[key]!.sessionPath).toBe('/s/b.jsonl')
  })

  test('Play answers keep their option labels without changing what is sent or queued', async () => {
    const { store, pc } = await setup()
    const key = await store.openSession({ cwd: '/p' })
    const question = 'Which plans?'
    const questions = [{ id: 'plans', question, kind: 'multi' as const, options: [{ label: 'Starter', value: 's' }, { label: 'Plus', value: 'p' }] }]
    await store.answerRequest({ sessionId: 'sid1', askId: 'q1', questions }, { plans: ['s', 'p'] }, key)
    expect(pc.received.find((m) => m.t === 'req' && m.path === '/play/answer')).toMatchObject({ body: { answers: { plans: ['s', 'p'] } } })
    const last = store.getState().sessions[key]!.view.items.at(-1)
    expect(last).toMatchObject({ kind: 'user', reply: [{ question, answer: 'Starter, Plus' }] })
    expect(last?.kind === 'user' && last.text).toContain('→ s, p')
  })

  test("an answer that doesn't reach the computer opens the question again", async () => {
    const { store, pc } = await setup()
    const key = await store.openSession({ cwd: '/p' })
    pc.send(pc.live().at(-1)!, { t: 'evt', session: 'sid1', type: 'ask_user', data: { id: 'q2', questions: [{ id: 'a', question: 'A?', kind: 'text' }] } })
    await until(() => store.getState().sessions[key]!.view.items.some((i) => i.kind === 'ask'))
    pc.handler = (msg, reply) => {
      if (msg.t === 'req') reply({ t: 'res', id: msg.id, status: 500, body: { error: 'The computer went away.' } })
    }
    await expect(store.answer(key, 'q2', { a: 'yes' })).rejects.toThrow('The computer went away.')
    const ask = store.getState().sessions[key]!.view.items.find((i) => i.kind === 'ask')
    expect(ask).toMatchObject({ kind: 'ask', prompt: { id: 'q2' } })
    expect(ask && 'sent' in ask ? ask.sent : undefined).toBeUndefined()
    expect(ask && 'answers' in ask ? ask.answers : undefined).toBeUndefined()
  })

  test('reopens its sessions by file after the computer comes back', async () => {
    const { store, pc, opened, bump } = await setup()
    const key = await store.openSession({ sessionPath: '/s/a.jsonl', cwd: '/p' })
    pc.setHost(false)
    await until(() => store.getState().link === 'computer-offline')
    bump()
    pc.received.length = 0
    pc.setHost(true)
    await until(() => store.getState().sessions[key]!.sessionId === 'sid2')
    expect(opened.at(-1)).toContain('/s/a.jsonl')
    await until(() => pc.received.some((m) => m.t === 'sub' && m.session === 'sid2'))
  })

  test('coming back to the front replaces a dead socket and fills in the thread without reloading it', async () => {
    const { store, pc, opened } = await setup()
    const key = await store.openSession({ sessionPath: '/s/a.jsonl', cwd: '/p' })
    const s = () => store.getState().sessions[key]!
    await until(() => s().view.state?.model === 'opus')
    const items = s().view.items.length
    expect(items).toBe(2)
    let fewest = items
    const off = store.subscribe(() => (fewest = Math.min(fewest, s().view.items.length)))
    // The app slept: its socket died without a word.
    const before = pc.clients.length
    pc.live().at(-1)!.closed = true
    pc.received.length = 0
    store.wake()
    store.wake()
    await until(() => store.getState().link === 'online' && pc.clients.length === before + 1)
    await until(() => pc.received.some((m) => m.t === 'sub' && m.session === 'sid1'))
    await until(() => !s().opening)
    off()
    expect(pc.clients.length).toBe(before + 1)
    expect(store.getState().linkedOnce).toBe(true)
    expect(opened).toHaveLength(2)
    expect(pc.received.some((m) => m.t === 'req' && m.path === '/history')).toBe(false)
    expect(fewest).toBe(items)
    expect(s().view.items).toHaveLength(items)
  })

  test('plan decisions go out as the desktop sends them, and a failure puts the review back', async () => {
    const { store, pc } = await setup()
    const key = await store.openSession({ cwd: '/p' })
    const client = pc.live().at(-1)!
    pc.send(client, { t: 'evt', session: 'sid1', type: 'plan_review', data: { planPath: '/p/plan.md', content: '# Plan' } })
    await until(() => store.getState().sessions[key]!.view.planReview !== null)
    await store.planDecision(key, 'accepted')
    const reqs = pc.received.filter((m) => m.t === 'req')
    const accept = reqs.findIndex((m) => m.path === '/plan/accept')
    expect(reqs[accept]).toMatchObject({ session: 'sid1', body: { planPath: '/p/plan.md' } })
    // /plan/accept only accepts: the build needs its own prompt, in the same session.
    expect(reqs[accept + 1]).toMatchObject({
      path: '/prompt',
      session: 'sid1',
      body: { text: 'The plan has been approved. Implement it now, following each step in order.' },
    })
    const view = store.getState().sessions[key]!.view
    expect(view.planReview).toBeNull()
    expect(view.items.at(-1)).toMatchObject({ kind: 'plan_decision', decision: 'accepted' })

    pc.send(client, { t: 'evt', session: 'sid1', type: 'plan_review', data: { planPath: '/p/plan.md', content: '# Plan 2' } })
    await until(() => store.getState().sessions[key]!.view.planReview !== null)
    pc.handler = (msg, reply) => {
      if (msg.t === 'req') reply({ t: 'res', id: msg.id, status: 409, body: { error: 'A run is still finishing.' } })
    }
    await expect(store.planDecision(key, 'revise', 'smaller steps')).rejects.toThrow('A run is still finishing.')
    expect(store.getState().sessions[key]!.view.planReview?.content).toBe('# Plan 2')
    const revise = pc.received.filter((m) => m.t === 'req' && m.path === '/prompt').at(-1)
    expect(revise).toMatchObject({ body: { meta: { planRevision: true } } })
  })

  test('an MCP request is answered by id and then cleared', async () => {
    const { store, pc } = await setup()
    const key = await store.openSession({ cwd: '/p' })
    pc.send(pc.live().at(-1)!, { t: 'evt', session: 'sid1', type: 'mcp_elicit', data: { id: 'e1', server: 'linear', message: 'Which team?', requestedSchema: {} } })
    await until(() => store.getState().sessions[key]!.view.mcpElicit !== null)
    await store.elicit(key, 'accept', { team: 'core' })
    expect(pc.received.find((m) => m.t === 'req' && m.path === '/mcp/elicit/e1')).toMatchObject({ body: { action: 'accept', content: { team: 'core' } } })
    expect(store.getState().sessions[key]!.view.mcpElicit).toBeNull()
  })

  test('the live list arrives from the computer', async () => {
    const { store, pc } = await setup()
    pc.send(pc.live().at(-1)!, {
      t: 'live',
      sessions: [{ sessionId: 'x', sessionPath: '/s/x.jsonl', cwd: '/p', mode: 'code', chatAgent: 'general', title: 'Fix CI', status: 'ask', window: true, phone: false }],
    })
    await until(() => store.getState().live.length === 1)
    expect(store.getState().live[0]!.status).toBe('ask')
  })

  test('a question showing up in the live list plays the ask sound', async () => {
    const { store, pc, cues } = await setup()
    const live = (status: string) => ({ t: 'live', sessions: [{ sessionId: 'x', sessionPath: '/s/x.jsonl', cwd: '/p', mode: 'code', chatAgent: 'general', title: null, status, window: false, phone: true }] })
    pc.send(pc.live().at(-1)!, live('run'))
    await until(() => store.getState().live[0]?.status === 'run')
    pc.send(pc.live().at(-1)!, live('ask'))
    await until(() => store.getState().live[0]?.status === 'ask')
    expect(cues).toEqual(['ask'])
  })

  test('being unpaired on the computer forgets the pairing', async () => {
    const { store, pc, saved } = await setup()
    await store.openSession({ cwd: '/p' })
    pc.send(pc.live().at(-1)!, { t: 'bye', reason: 'unpaired' })
    await until(() => store.getState().link === 'unpaired')
    expect(saved()).toBeNull()
    expect(store.getState().sessions).toEqual({})
  })

  test('Unpair on the phone tells the computer and forgets it', async () => {
    const { store, pc, saved } = await setup()
    await store.unpair()
    expect(pc.received.some((m) => m.t === 'req' && m.path === '/phone/forget')).toBe(true)
    expect(saved()).toBeNull()
    expect(store.getState().paired).toBeNull()
  })
})

describe('AppStore Play', () => {
  test('takes Play state from pushes, and loads it on demand', async () => {
    const { store, pc } = await setup()
    const state = { channels: [channel()], requests: [] }
    pc.send(pc.live().at(-1)!, { t: 'play', state })
    await until(() => store.getState().play !== null)
    expect(store.getState().play).toEqual(state)
    pc.handler = (msg, reply) => {
      if (msg.t === 'req' && msg.path === '/play') reply({ t: 'res', id: msg.id, status: 500, body: { error: 'nope' } })
    }
    await store.loadPlay()
    expect(store.getState().playError).toBe('nope')
  })

  test('opens a captain in its folder and a coder in its project, once each', async () => {
    const { store, opened } = await setup()
    const c = channel()
    const lead = await store.openCaptain(c)
    expect(JSON.parse(opened[0]!)).toEqual({ mode: 'code', cwd: c.dir, sessionPath: '/s/lead.jsonl' })
    expect(store.getState().sessions[lead]!.play).toEqual({ channelId: 'web', project: null })
    expect(await store.openCaptain(channel({ leadSessionPath: undefined }))).toBe(lead)
    await store.openCoder(c, { project: '/p/app', sessionPath: '/s/c1.jsonl' })
    expect(JSON.parse(opened[1]!)).toEqual({ mode: 'code', cwd: '/p/app', sessionPath: '/s/c1.jsonl' })
    await expect(store.openCoder(c, { project: '/p/app', sessionPath: null })).rejects.toThrow("app's job hasn't started yet.")
  })

  test("sends each channel action to Play's route with its method", async () => {
    const { store, pc } = await setup()
    pc.handler = (msg, reply) => {
      if (msg.t !== 'req') return
      const body = msg.path === '/play/channels' ? { channel: channel({ id: 'new' }) } : { ok: true, folders: [], about: {}, channel: channel() }
      reply({ t: 'res', id: msg.id, status: 200, body })
    }
    const made = await store.createChannel({ name: ' new ', folders: ['/p/app', '/p/site'], watches: { '/p/site': { ci: false, pr: true } } })
    expect(made.skipped).toEqual([])
    await store.updateChannel('new', { name: 'renamed' })
    await store.removeProject('new', '/p/app')
    await store.setAbout('new', '/p/site', 'A site.')
    await store.refreshAbout('new', '/p/site')
    await store.answerRequest({ sessionId: 's9', askId: 'q1' }, { a: 'yes' })
    await store.removeChannel('new')
    const sent = pc.received.flatMap((m) => (m.t === 'req' && m.path.startsWith('/play') ? [[m.method, m.path, m.session ?? null, m.body ?? null]] : []))
    expect(sent).toEqual([
      ['POST', '/play/channels', null, { name: 'new' }],
      ['POST', '/play/channels/new/folders', null, { path: '/p/app' }],
      ['POST', '/play/channels/new/folders', null, { path: '/p/site', watch: { ci: false, pr: true } }],
      ['PATCH', '/play/channels/new', null, { name: 'renamed' }],
      ['DELETE', '/play/channels/new/folders', null, { path: '/p/app' }],
      ['PUT', '/play/channels/new/about', null, { folder: '/p/site', text: 'A site.' }],
      ['POST', '/play/channels/new/about/refresh', null, { folder: '/p/site' }],
      ['POST', '/play/answer', null, { sessionId: 's9', askId: 'q1', answers: { a: 'yes' } }],
      ['DELETE', '/play/channels/new', null, null],
    ])
  })
})

test('offline open and retries share one attach, preserving initial history', async () => {
  const { store, pc, opened } = await setup()
  pc.setHost(false)
  await until(() => store.getState().link === 'computer-offline')
  const opening = store.openSession({ sessionPath: '/s/a.jsonl' })
  const key = store.getState().currentKey!
  const retries = [store.retry(key), store.retry(key)]
  pc.setHost(true)
  await Promise.all([opening, ...retries])
  expect(opened).toHaveLength(1)
  expect(store.getState().sessions[key]!.view.items).toHaveLength(2)
  expect(pc.received.filter(m => m.t === 'req' && m.path === '/history')).toHaveLength(1)
})

test('a late open cannot subscribe after close', async () => {
  const { store, pc } = await setup()
  const handler = pc.handler!
  let finish: (() => void) | undefined
  pc.handler = (msg, reply) => {
    if (msg.t === 'req' && msg.path === '/phone/open') finish = () => handler(msg, reply)
    else handler(msg, reply)
  }
  const opening = store.openSession({ sessionPath: '/s/a.jsonl' })
  await until(() => !!finish)
  await store.closeSession(store.getState().currentKey!)
  finish!()
  await opening
  expect(store.getState().sessions).toEqual({})
  expect(pc.received.filter(m => m.t === 'sub' || (m.t === 'req' && m.path === '/history'))).toHaveLength(0)
})

test('re-pairing with the same session id does not reuse the previous computer’s image', async () => {
  const { store, saved, imageReads, pc } = await setup()
  const key = await store.openSession({ sessionPath: '/s/a.jsonl' })
  await store.readImage(key, 'same.png')
  const creds = saved()!
  await store.unpair()
  store.adoptPairing(creds, PhoneLink.resume({ socket: pc.socket, random, timing }, creds))
  const next = await store.openSession({ sessionPath: '/s/a.jsonl' })
  await store.readImage(next, 'same.png')
  expect(imageReads).toHaveLength(2)
})

test('an evicted failure cannot remove a replacement image read', async () => {
  const { store, pc, imageReads } = await setup()
  const key = await store.openSession({ cwd: '/p' })
  const handler = pc.handler!
  let fail: (() => void) | undefined
  pc.handler = (msg, reply) => {
    if (!fail && msg.t === 'req' && msg.path.startsWith('/image?')) fail = () => reply({ t: 'res', id: msg.id, status: 404, body: {} })
    else handler(msg, reply)
  }
  const old = store.readImage(key, 'same.png')
  for (let i = 0; i < 8; i++) await store.readImage(key, `${i}.png`)
  await store.readImage(key, 'same.png')
  fail!()
  await expect(old).rejects.toThrow()
  await store.readImage(key, 'same.png')
  expect(imageReads).toHaveLength(9)
})

test('a delayed initial history cannot replace the new host’s transcript', async () => {
  const { store, pc, bump } = await setup()
  const handler = pc.handler
  let stale: (() => void) | undefined
  pc.handler = (msg, reply) => {
    if (msg.t === 'req' && msg.path === '/history' && msg.session === 'sid1') {
      stale = () => reply({ t: 'res', id: msg.id, status: 200, body: { history: [] } })
    } else handler(msg, reply)
  }
  const opening = store.openSession({ sessionPath: '/s/a.jsonl' })
  const key = store.getState().currentKey!
  await until(() => !!stale)
  pc.setHost(false)
  await until(() => store.getState().link === 'computer-offline')
  bump()
  pc.setHost(true)
  await until(() => store.getState().sessions[key]?.sessionId === 'sid2')
  stale!()
  await opening
  const session = store.getState().sessions[key]!
  expect(session.sessionId).toBe('sid2')
  expect(session.view.items).toHaveLength(2)
  expect(pc.received.filter(m => m.t === 'sub' && m.session === 'sid1')).toHaveLength(0)
})
