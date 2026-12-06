import { afterEach, describe, expect, test } from 'bun:test'
import { FakeComputer, random, until } from '../test-support/fake-computer'
import { PhoneLink, type Credentials, type LinkDeps } from '../wire/link'
import { AppStore } from './app'

const timing = { backoffBaseMs: 5, backoffMaxMs: 20, handshakeMs: 500, requestMs: 2000 }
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
    if (msg.path === '/history') {
      return reply({ t: 'res', id: msg.id, status: 200, body: { history: [{ role: 'user', text: 'earlier' }, { role: 'assistant', text: 'reply' }] } })
    }
    reply({ t: 'res', id: msg.id, status: 200, body: { ok: true } })
  }
  const store = new AppStore({
    makeLink: (c) => PhoneLink.resume(deps, c),
    loadCredentials: () => saved,
    saveCredentials: (c) => (saved = c),
  })
  stores.push(store)
  await until(() => store.getState().link === 'online')
  return { pc, store, opened, saved: () => saved, bump: () => sessionNo++ }
}

describe('AppStore', () => {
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
