// Live end to end for Play: a real desktop sidecar in a throwaway HOME, a scripted
// model (no spend), the deployed relay, and the phone's own PhoneLink and AppStore.
//   bun scripts/e2e-play.ts <path to app-sidecar.js> <wss://relay-url> [--keep]
// Checks: a job's coder row appears; the coder's question is answered from Needs you;
// its reply reaches the captain's thread live; and opening a captain while it works
// headless joins that session (phone and window) instead of starting a second one; and a
// reply's local image is read through the relay (`GET /image`), images only.
// --keep leaves the daemon running and prints a pairing link for the Simulator.
import { spawn } from 'node:child_process'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import { PhoneLink, parsePairing, type Credentials, type SocketFactory } from '../src/wire/link'
import { AppStore } from '../src/store/app'
import { projectWatchOf } from '../src/store/play'
import type { Item } from '../src/store/types'

const [sidecarPath, relay, flag] = process.argv.slice(2)
if (!sidecarPath || !relay) throw new Error('usage: bun scripts/e2e-play.ts <app-sidecar.js> <wss://relay-url> [--keep]')
const keep = flag === '--keep'

const ok = (cond: unknown, what: string) => {
  if (!cond) throw new Error(`FAIL: ${what}`)
  console.log(`ok  ${what}`)
}
const until = async (cond: () => unknown, what: string, ms = 60_000) => {
  const end = Date.now() + ms
  while (!cond()) {
    if (Date.now() > end) throw new Error(`FAIL: timed out waiting for ${what}`)
    await new Promise((r) => setTimeout(r, 50))
  }
}

const home = await mkdtemp(path.join(os.tmpdir(), 'gg-play-e2e-home-'))
const project = await realpath(await mkdtemp(path.join(os.tmpdir(), 'gg-play-e2e-app-')))
await writeFile(path.join(project, 'README.md'), '# Test app\nA tiny app for the phone check.\n')
// A 1×1 PNG a reply could show (`![](out/shot.png)`), and a text file dressed as one.
await mkdir(path.join(project, 'out'), { recursive: true })
await writeFile(path.join(project, 'out', 'shot.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'))
await writeFile(path.join(project, 'out', 'fake.png'), 'not an image')

// ── the scripted model (OpenAI-compatible, as deepseek) ──
type Msg = { role?: string; content?: unknown; tool_calls?: unknown[] }
type Reply = { text: string; delayMs?: number } | { tool: string; args: Record<string, unknown> }
const said = (m: Msg | undefined) => JSON.stringify(m?.content ?? '')
function script(body: { messages?: Msg[]; tools?: { function?: { name?: string } }[] }): Reply {
  const messages = body.messages ?? []
  const system = messages.filter((m) => m.role === 'system').map(said).join('\n')
  const tools = new Set((body.tools ?? []).map((t) => t.function?.name))
  const last = messages.at(-1)
  if (system.includes('You read one software project')) return { text: 'A tiny test app for the phone check.' }
  if (tools.has('start_job')) {
    if (last?.role === 'tool') return { text: 'Sent the job to the coder.' }
    if (said(last).includes('SEND_JOB')) return { tool: 'start_job', args: { project, title: 'Pick a colour', text: 'ASK_ME: ask the user to pick a colour, then reply with it.' } }
    // A coder's reply: slow, so the captain is caught working.
    if (said(last).includes('Reply from')) return { text: 'Noted: the coder finished.', delayMs: 6000 }
    return { text: 'Hello from the captain.' }
  }
  if (last?.role === 'tool') return { text: 'Done: the user picked Blue.' }
  if (messages.some((m) => said(m).includes('ASK_ME'))) {
    return { tool: 'ask_user', args: { questions: [{ id: 'c', question: 'Pick a colour', kind: 'choice', options: [{ label: 'Red' }, { label: 'Blue' }] }] } }
  }
  return { text: 'Done.' }
}
const chunk = (delta: Record<string, unknown>, finish: string | null) =>
  `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 0, model: 'deepseek-v4-pro', choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
const model = http.createServer((req, res) => {
  let raw = ''
  req.on('data', (c) => (raw += c))
  req.on('end', async () => {
    if (req.method !== 'POST' || !req.url?.endsWith('/chat/completions')) return void res.writeHead(404).end()
    const body = JSON.parse(raw)
    const reply = script(body)
    if ('delayMs' in reply && reply.delayMs) await new Promise((r) => setTimeout(r, reply.delayMs))
    const usage = { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }
    if (body.stream === false) {
      const message = 'text' in reply ? { role: 'assistant', content: reply.text } : { role: 'assistant', content: null, tool_calls: [{ id: `call_${reply.tool}_${Date.now()}`, type: 'function', function: { name: reply.tool, arguments: JSON.stringify(reply.args) } }] }
      res.writeHead(200, { 'content-type': 'application/json' })
      return void res.end(JSON.stringify({ id: 'x', object: 'chat.completion', created: 0, model: 'deepseek-v4-pro', choices: [{ index: 0, message, finish_reason: 'text' in reply ? 'stop' : 'tool_calls' }], usage }))
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    if ('text' in reply) {
      res.write(chunk({ role: 'assistant', content: reply.text }, null))
      res.write(chunk({}, 'stop'))
    } else {
      res.write(chunk({ role: 'assistant', tool_calls: [{ index: 0, id: `call_${reply.tool}_${Date.now()}`, type: 'function', function: { name: reply.tool, arguments: JSON.stringify(reply.args) } }] }, null))
      res.write(chunk({}, 'tool_calls'))
    }
    res.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 0, model: 'deepseek-v4-pro', choices: [], usage })}\n\n`)
    res.end('data: [DONE]\n\n')
  })
})
await new Promise<void>((r) => model.listen(0, '127.0.0.1', r))
const modelPort = (model.address() as AddressInfo).port
await mkdir(path.join(home, '.gg'), { recursive: true })
await writeFile(path.join(home, '.gg', 'auth.json'), JSON.stringify({ deepseek: { accessToken: 'sk-test', refreshToken: '', expiresAt: Date.now() + 1e9, baseUrl: `http://127.0.0.1:${modelPort}/v1` } }))
await writeFile(path.join(home, '.gg', 'settings.json'), JSON.stringify({ provider: 'deepseek', model: 'deepseek-v4-pro', autoCompact: false }))

// ── the desktop daemon ──
const child = spawn('node', [sidecarPath], {
  env: { ...process.env, HOME: home, USERPROFILE: home, GG_APP_PORT: '0', GG_APP_CWD: project },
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
const store = new AppStore({ makeLink: (c) => PhoneLink.resume(deps, c), loadCredentials: () => null, saveCredentials: (c) => (saved = c) })
const items = (key: string): Item[] => store.getState().sessions[key]?.view.items ?? []
const view = (key: string) => store.getState().sessions[key]!.view
const play = () => store.getState().play
const channel = () => play()?.channels.find((c) => c.name === 'phone')
const liveCaptain = () => store.getState().live.find((l) => l.play?.channelId === channel()?.id && l.play?.project === null)

try {
  homeSession = (await desk<{ sessionId: string }>('POST', '/session', { cwd: project, mode: 'code' })).sessionId
  await desk('POST', '/phone/relay', { url: relay })
  const status = await desk<{ pairing?: { url: string } | null }>('POST', '/phone/pair', {})
  const link = PhoneLink.pair(deps, parsePairing(status.pairing!.url, Date.now()), 'E2E Play iPhone', 'ios')
  link.onPaired((c) => store.adoptPairing(c, link))
  link.start()
  await until(() => store.getState().link === 'online' && saved, 'the phone to pair over the relay', 30_000)
  await until(() => play() !== null, 'Play state on link', 15_000)
  ok(play()!.channels.length === 0, 'Play state arrives as soon as the phone links')

  // ── a channel, from the phone's New channel sheet ──
  const made = await store.createChannel({ name: 'phone', folders: [project], watches: { [project]: { ci: false, pr: false } } })
  ok(made.skipped.length === 0, 'the phone made a channel with its project')
  await until(() => channel() && channel()!.reading.length === 0 && channel()!.about[project], 'the project to be read', 60_000)
  ok(/tiny test app/.test(channel()!.about[project]!), 'its project was read and described (pushed to the phone)')
  ok(!projectWatchOf(channel()!, project).ci && !projectWatchOf(channel()!, project).pr, 'its watchers were saved off, as picked')

  // ── round 1: a job from the phone; its coder asks; answered from Needs you; the reply arrives live ──
  const lead = await store.openCaptain(channel()!)
  await until(() => view(lead).state, 'the captain to open', 60_000)
  ok(store.getState().sessions[lead]!.cwd === channel()!.dir, "the captain opened in its channel's folder")
  await store.send(lead, 'SEND_JOB please')
  await until(() => channel()!.coders.some((k) => k.project === project), 'the coder row', 60_000)
  ok(true, "sending a job shows the project's coder row")
  await until(() => play()!.requests.length === 1, "the coder's question in Needs you", 60_000)
  const request = play()!.requests[0]!
  ok(request.project === project && request.questions[0]?.question === 'Pick a colour', 'Needs you lists the coder asking')
  await store.answerRequest(request, { c: 'Blue' })
  await until(() => play()!.requests.length === 0, 'the request to clear', 30_000)
  ok(true, 'answering from Needs you settles the coder\'s question')
  await until(() => items(lead).some((i) => i.kind === 'user' && i.play?.kind === 'reply'), "the coder's reply in the captain's thread", 60_000)
  const reply = items(lead).find((i) => i.kind === 'user' && i.play?.kind === 'reply') as Extract<Item, { kind: 'user' }>
  ok(reply.play!.from === path.basename(project) && reply.play!.project === project && reply.play!.sessionPath, `the reply arrived live, labelled from ${reply.play!.from} with its Open work session`)
  await until(() => !view(lead).running && items(lead).some((i) => i.kind === 'assistant' && /Noted/.test(i.text)), "the captain's answer to the reply", 60_000)
  ok(items(lead).some((i) => i.kind === 'tools' && i.tools.some((t) => t.name === 'start_job')), 'the start_job call shows as a tool block')
  const coderKey = await store.openCoder(channel()!, { project, sessionPath: reply.play!.sessionPath! })
  await until(() => !store.getState().sessions[coderKey]!.opening, 'the coder thread to open', 60_000)
  ok(items(coderKey).some((i) => i.kind === 'user' && i.play?.kind === 'message' && i.play.title === 'Pick a colour'), "Open work shows the coder's thread with the captain's job")
  const image = await store.readImage(coderKey, 'out/shot.png')
  ok(image.startsWith('data:image/png;base64,iVBORw0KGgo'), "a reply's local image is read through the relay, against the coder's project")
  const refused = await store.readImage(coderKey, 'out/fake.png').then(() => null, (e: unknown) => String(e))
  ok(refused !== null && /not an image/.test(refused), 'a file that is not an image is refused')
  await store.closeSession(coderKey)

  // ── round 2: the captain works headless; the phone, then a window, open it: one session ──
  await store.closeSession(lead)
  await until(() => !liveCaptain(), 'the idle captain to close once the phone lets go', 30_000)
  ok(true, 'letting go of an idle captain closes it')
  const win = await desk<{ sessionId: string }>('POST', '/session', { cwd: channel()!.dir, mode: 'code', ...(channel()!.leadSessionPath ? { sessionPath: channel()!.leadSessionPath } : {}) })
  await desk('POST', '/prompt', { text: 'SEND_JOB again', attachments: [] }, win.sessionId)
  await until(() => play()!.requests.length === 1, "the second job's question", 60_000)
  await desk('DELETE', `/session/${win.sessionId}?detach=1`, undefined, '')
  await until(() => !liveCaptain(), 'the window to let go of the idle captain', 30_000)
  await store.answerRequest(play()!.requests[0]!, { c: 'Red' })
  await until(() => liveCaptain()?.status === 'run' && !liveCaptain()!.phone && !liveCaptain()!.window, 'a headless captain working on the reply', 60_000)
  const headless = liveCaptain()!.sessionId
  ok(true, `the reply opened the captain headless (${headless.slice(0, 8)})`)
  const again = await store.openCaptain(channel()!)
  await until(() => !store.getState().sessions[again]!.opening, 'the phone to open the captain', 30_000)
  ok(store.getState().sessions[again]!.sessionId === headless, 'the phone joined the working headless captain, not a second one')
  const fromWindow = await desk<{ sessionId: string }>('POST', '/session', { cwd: channel()!.dir, mode: 'code' })
  ok(fromWindow.sessionId === headless, 'a window opening the channel joins it too')
  await until(() => !view(again).running, 'the headless run to finish on the phone', 30_000)
  ok(items(again).some((i) => i.kind === 'user' && i.play?.kind === 'reply'), "the joined thread shows the coder's reply")
  await desk('DELETE', `/session/${fromWindow.sessionId}`, undefined, '')
  console.log('play e2e passed')
  if (keep) {
    const pair = await desk<{ pairing?: { url: string } | null }>('POST', '/phone/pair', {})
    console.log(`PAIR ${pair.pairing!.url}`)
    console.log('daemon left running for the Simulator; Ctrl-C to stop')
    await new Promise(() => {})
  }
} catch (err) {
  for (const s of Object.values(store.getState().sessions)) {
    console.log(`--- ${s.key} ${s.sessionId} running=${s.view.running} error=${s.error}`)
    for (const i of s.view.items.slice(-8)) console.log(`  ${i.kind} ${JSON.stringify(i).slice(0, 220)}`)
  }
  console.log(JSON.stringify(store.getState().play)?.slice(0, 1500))
  console.log(stderr.slice(-1500))
  throw err
} finally {
  await store.unpair().catch(() => {})
  child.kill('SIGTERM')
  await new Promise((r) => child.once('exit', r))
  model.close()
  await rm(home, { recursive: true, force: true })
  await rm(project, { recursive: true, force: true })
}
process.exit(0)
