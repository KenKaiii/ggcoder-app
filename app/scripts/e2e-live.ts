// Live end to end: a real desktop sidecar (your ~/.gg logins) ↔ the deployed
// relay ↔ the phone's own PhoneLink and AppStore, standing in for the screens.
//   bun scripts/e2e-live.ts <path to app-sidecar.js> <wss://relay-url>
// Spends a few short prompts on a cheap model; the test pairing is undone and the
// test sessions are moved to the Trash afterwards.
import { spawn } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { mkdtemp, readdir, rename, rm } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { PhoneLink, parsePairing, type Credentials, type SocketFactory } from '../src/wire/link'
import { AppStore } from '../src/store/app'
import type { Item } from '../src/store/types'

const [sidecarPath, relay] = process.argv.slice(2)
if (!sidecarPath || !relay) throw new Error('usage: bun scripts/e2e-live.ts <app-sidecar.js> <wss://relay-url>')

const ok = (cond: unknown, what: string) => {
  if (!cond) throw new Error(`FAIL: ${what}`)
  console.log(`ok  ${what}`)
}
const until = async (cond: () => unknown, what: string, ms = 120_000) => {
  const end = Date.now() + ms
  while (!cond()) {
    if (Date.now() > end) throw new Error(`FAIL: timed out waiting for ${what}`)
    await new Promise((r) => setTimeout(r, 50))
  }
}

const project = await mkdtemp(path.join(os.tmpdir(), 'gg-phone-e2e-'))
const child = spawn('node', [sidecarPath], {
  env: { ...process.env, GG_APP_PORT: '0', GG_APP_CWD: project },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let stderr = ''
child.stderr.on('data', (d) => (stderr = (stderr + d).slice(-4000)))
const { port, token } = await new Promise<{ port: number; token: string }>((resolve, reject) => {
  let out = ''
  const t = setTimeout(() => reject(new Error(`sidecar did not start\n${stderr}`)), 90_000)
  child.stdout.on('data', (d) => {
    out += d
    const m = out.match(/GG_APP_LISTENING (\d+) (\S+)/)
    if (m) {
      clearTimeout(t)
      resolve({ port: Number(m[1]), token: m[2]! })
    }
  })
  child.on('exit', (code) => reject(new Error(`sidecar exited ${code}\n${stderr}`)))
})

// The desktop window's side: plain daemon HTTP, as the Tauri app calls it.
let homeSession = ''
const desk = async <T = any>(method: string, url: string, body?: unknown, session = homeSession): Promise<T> => {
  const r = await fetch(`http://127.0.0.1:${port}${url}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-gg-token': token, ...(session ? { 'x-gg-session': session } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
  const text = await r.text()
  if (!r.ok) throw new Error(`${method} ${url} → ${r.status} ${text.slice(0, 300)}`)
  return (text ? JSON.parse(text) : null) as T
}

const bunSocket: SocketFactory = (url, on) => {
  const ws = new WebSocket(url)
  ws.onopen = () => on.open()
  ws.onmessage = (e) => on.message(String(e.data))
  ws.onclose = () => on.closed()
  return { send: (t) => ws.send(t), close: () => ws.close() }
}
const deps = { socket: bunSocket, random: (n: number) => new Uint8Array(randomBytes(n)) }

let saved: Credentials | null = null
const store = new AppStore({
  makeLink: (c) => PhoneLink.resume(deps, c),
  loadCredentials: () => null,
  saveCredentials: (c) => (saved = c),
})

const cheap = async (session: string) => {
  const ids = [...new Set(JSON.stringify(await desk('GET', '/models', undefined, session)).match(/claude-[a-z0-9.-]+/g) ?? [])]
  const id = ids.find((m) => m.includes('haiku')) ?? ids.find((m) => m.includes('sonnet'))
  if (!id) console.log(`    no cheap Claude model among: ${ids.join(' ')}`)
  if (id) await desk('POST', '/model', { model: id }, session)
  return id ?? '(default)'
}
const items = (key: string): Item[] => store.getState().sessions[key]?.view.items ?? []
const view = (key: string) => store.getState().sessions[key]!.view
const lastReply = (key: string) => [...items(key)].reverse().find((i) => i.kind === 'assistant')
const idle = (key: string) => () => !view(key).running && view(key).runState === 'idle'
const dump = () => {
  for (const s of Object.values(store.getState().sessions)) {
    console.log(`--- ${s.key} ${s.sessionId} running=${s.view.running} ${s.view.runState} error=${s.error}`)
    for (const i of s.view.items.slice(-8)) console.log(`  ${i.kind} ${JSON.stringify(i).slice(0, 220)}`)
  }
}

try {
  // ── pairing (from the desktop's Settings, which runs in a window's session) ──
  homeSession = (await desk<{ sessionId: string }>('POST', '/session', { cwd: project, mode: 'code' })).sessionId
  await desk('POST', '/phone/relay', { url: relay })
  const status = await desk<{ pairing?: { url: string } | null }>('POST', '/phone/pair', {})
  const url = status.pairing?.url
  ok(url?.startsWith('ggcoder://pair?d='), 'the desktop shows a pairing link')
  const link = PhoneLink.pair(deps, parsePairing(url!, Date.now()), 'E2E iPhone', 'ios')
  link.onPaired((c) => store.adoptPairing(c, link))
  link.start()
  await until(() => store.getState().link === 'online' && saved, 'the phone to pair and come online', 30_000)
  ok(true, 'the phone paired over the deployed relay and saved its credentials')
  const phones = await desk<{ phones: { name: string }[] }>('GET', '/phone')
  ok(phones.phones.some((p) => p.name === 'E2E iPhone'), 'the desktop lists the phone')

  // ── a phone session streams a reply ──
  const key = await store.openSession({ cwd: project, mode: 'code' })
  await until(() => view(key).state, 'the session to open and send ready', 60_000)
  const sid = store.getState().sessions[key]!.sessionId!
  console.log(`    model: ${await cheap(sid)}`)
  let sawLive = false
  const offLive = store.subscribe(() => {
    const r = lastReply(key)
    if (r?.kind === 'assistant' && r.live) sawLive = true
  })
  await store.send(key, 'Reply with exactly the words: phone check passed')
  await until(() => view(key).running, 'the run to start', 30_000)
  await until(idle(key), 'the reply to finish')
  offLive()
  const reply = lastReply(key)
  ok(reply?.kind === 'assistant' && /phone check passed/i.test(reply.text), `the reply streamed to the phone ("${reply?.kind === 'assistant' ? reply.text.trim() : ''}")`)
  ok(sawLive, 'the reply arrived live, not all at once')

  // ── the agent asks a question; the phone answers ──
  await store.send(
    key,
    'Use the ask_user tool once with one choice question "Pick a colour" with options Red and Blue. After my answer, reply with only the colour I picked.',
  )
  await until(() => items(key).some((i) => i.kind === 'ask' && !i.sent), 'a question card')
  const ask = items(key).find((i) => i.kind === 'ask' && !i.sent) as Extract<Item, { kind: 'ask' }>
  const q = ask.prompt.questions[0]!
  const blue = q.options?.find((o) => /blue/i.test(o.label))
  ok(blue, `the question card shows its options (${q.options?.map((o) => o.label).join(', ')})`)
  await store.answer(key, ask.prompt.id, { [q.id]: blue!.value ?? blue!.label })
  await until(idle(key), 'the run after the answer')
  ok(/blue/i.test((lastReply(key) as { text?: string })?.text ?? ''), 'the agent got the phone\'s answer')

  // ── plan mode: the phone approves the plan ──
  await store.send(
    key,
    'Call enter_plan. Then write a one-step plan, "Create hello.txt containing hi", to a plan file and call exit_plan with it. Keep it to one step.',
  )
  await until(() => view(key).planReview, 'the plan review', 180_000)
  ok(view(key).planReview!.content.length > 0, 'the plan review reached the phone')
  await store.planDecision(key, 'accepted')
  ok(items(key).some((i) => i.kind === 'plan_decision' && i.decision === 'accepted'), 'the phone approved the plan')
  await until(() => view(key).running, 'the implementation run to start', 60_000)
  await until(idle(key), 'the implementation run', 180_000)
  const made = await Bun.file(path.join(project, 'hello.txt')).text().catch(() => '')
  ok(/hi/.test(made), 'the approved plan was implemented (hello.txt written)')

  // ── stop a run from the phone ──
  await store.send(key, 'Count slowly from 1 to 300, one number per line, with a short sentence after each number.')
  await until(() => lastReply(key)?.kind === 'assistant' && (lastReply(key) as { live?: boolean }).live, 'the long reply to start', 60_000)
  await store.cancel(key)
  await until(idle(key), 'the run to stop', 30_000)
  ok(items(key).some((i) => i.kind === 'info' && /stopped this run from your phone/i.test(i.text)), 'the run stopped from the phone and says so')

  // ── the phone's session shows on the desktop ──
  const phoneSession = store.getState().sessions[key]!
  const st = await desk<{ sessionPath?: string }>('GET', '/state', undefined, sid)
  ok(st.sessionPath === phoneSession.sessionPath, 'the desktop sees the phone\'s session')
  const listed = JSON.stringify(await desk('GET', `/sessions?cwd=${encodeURIComponent(project)}`))
  ok(listed.includes(path.basename(phoneSession.sessionPath!)), 'the desktop\'s session list includes it')

  // ── a desktop window's session opens on the phone ──
  const win = await desk<{ sessionId: string }>('POST', '/session', { cwd: project, mode: 'code' })
  await cheap(win.sessionId)
  await desk('POST', '/prompt', { text: 'Reply with exactly: from the desktop', attachments: [] }, win.sessionId)
  await until(() => store.getState().live.some((l) => l.sessionId === win.sessionId && l.window), 'the window session in the phone\'s live list', 30_000)
  ok(true, 'the phone\'s drawer lists the desktop window\'s session')
  await until(() => store.getState().live.find((l) => l.sessionId === win.sessionId)?.status === 'idle' && store.getState().live.find((l) => l.sessionId === win.sessionId)?.sessionPath, 'the desktop run to finish')
  const winPath = store.getState().live.find((l) => l.sessionId === win.sessionId)!.sessionPath!
  const k2 = await store.openSession({ sessionPath: winPath })
  await until(() => !store.getState().sessions[k2]!.opening, 'the phone to open the desktop session', 60_000)
  ok(store.getState().sessions[k2]!.sessionId === win.sessionId, 'the phone joined the same live session, not a copy')
  ok(/from the desktop/i.test((lastReply(k2) as { text?: string })?.text ?? ''), 'the phone loaded its history')
  await desk('POST', '/prompt', { text: 'Reply with exactly: second desktop turn', attachments: [] }, win.sessionId)
  await until(() => /second desktop turn/i.test((lastReply(k2) as { text?: string })?.text ?? '') && idle(k2)(), 'the desktop\'s next turn on the phone')
  ok(true, 'a turn sent on the desktop streams to the phone')

  // ── unpair from the phone ──
  await store.closeSession(k2)
  await store.closeSession(key)
  await store.unpair()
  const after = await desk<{ phones: unknown[] }>('GET', '/phone')
  ok(after.phones.length === phones.phones.length - 1, 'unpairing on the phone removes it on the desktop')
  console.log('live e2e passed')
} catch (err) {
  dump()
  throw err
} finally {
  // Leave nothing behind: no test pairings (their relay tokens are revoked too) and no test sessions.
  const left = await desk<{ phones: { id: string; name: string }[] }>('GET', '/phone').catch(() => ({ phones: [] }))
  for (const p of left.phones.filter((p) => p.name === 'E2E iPhone')) await desk('POST', '/phone/unpair', { id: p.id }).catch(() => {})
  child.kill('SIGTERM')
  await new Promise((r) => child.once('exit', r))
  const sessions = path.join(os.homedir(), '.gg', 'sessions')
  const ours = (await readdir(sessions)).filter((d) => d.endsWith(path.basename(project)))
  for (const d of ours) await rename(path.join(sessions, d), path.join(os.homedir(), '.Trash', `${d}-${Date.now()}`))
  await rm(project, { recursive: true, force: true })
}
process.exit(0)
