// Phone wire ↔ real relay ↔ real desktop bridge, end to end:
//   bun scripts/wire-smoke.ts <path to gg-framework>/packages/ggcoder/src/app-sidecar/phone-bridge/bridge.ts [ws://127.0.0.1:8787]
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { mkdtemp, rm } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import { PhoneLink, parsePairing, type SocketFactory } from '../src/wire/link'

const [bridgePath, relay = 'ws://127.0.0.1:8787'] = process.argv.slice(2)
if (!bridgePath) throw new Error('usage: bun scripts/wire-smoke.ts <bridge.ts> [relay]')
const { startPhoneBridge } = (await import(path.resolve(bridgePath))) as typeof import('./bridge-types')

const ok = (cond: unknown, what: string) => {
  if (!cond) throw new Error(`FAIL: ${what}`)
  console.log(`ok  ${what}`)
}
const until = async (cond: () => boolean, what: string, ms = 8000) => {
  const end = Date.now() + ms
  while (!cond()) {
    if (Date.now() > end) throw new Error(`FAIL: timed out waiting for ${what}`)
    await new Promise((r) => setTimeout(r, 20))
  }
}

// A daemon with /state and an event stream.
const token = 'smoke-token'
const daemon = http.createServer((req, res) => {
  if (req.headers['x-gg-token'] !== token) return void res.writeHead(401).end()
  if (req.url?.startsWith('/events?session=s1')) {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.write(`data: ${JSON.stringify({ type: 'ready', data: { running: false, model: 'smoke' } })}\n\n`)
    setTimeout(() => res.write(`data: ${JSON.stringify({ type: 'text_delta', data: { text: 'héllo 🙂' } })}\n\n`), 50)
    return
  }
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ url: req.url, session: req.headers['x-gg-session'] ?? null, big: req.url === '/history' ? 'x'.repeat(800_000) : undefined }))
})
await new Promise<void>((r) => daemon.listen(0, '127.0.0.1', r))
const port = (daemon.address() as AddressInfo).port

const held = new Set<string>()
const dir = await mkdtemp(path.join(os.tmpdir(), 'gg-wire-smoke-'))
const bridge = await startPhoneBridge({
  file: path.join(dir, 'phone.json'),
  daemon: { port, token },
  version: 'smoke',
  log: () => {},
  host: {
    open: async (req, holder) => {
      held.add(`s1|${holder}`)
      return { sessionId: 's1', sessionPath: req.sessionPath ?? null, cwd: req.cwd ?? '/' }
    },
    release: (id, holder) => void held.delete(`${id}|${holder}`),
    holds: (id, holder) => held.has(`${id}|${holder}`),
    live: () => [],
    playState: async () => ({ channels: [], requests: [] }),
  },
})

const bunSocket: SocketFactory = (url, on) => {
  const ws = new WebSocket(url)
  ws.onopen = () => on.open()
  ws.onmessage = (e) => on.message(String(e.data))
  ws.onclose = () => on.closed()
  return { send: (t) => ws.send(t), close: () => ws.close() }
}
const deps = { socket: bunSocket, random: (n: number) => new Uint8Array(randomBytes(n)) }

try {
  await bridge.setRelay(relay)
  const { url } = bridge.startPairing()
  ok(url.startsWith('ggcoder://pair?d='), 'the desktop shows a pairing link')
  const payload = parsePairing(url, Date.now())
  const link = PhoneLink.pair(deps, payload, 'Smoke iPhone', 'ios')
  let paired = false
  link.onPaired(() => (paired = true))
  link.start()
  await until(() => link.status === 'online', 'the phone to come online')
  ok(paired, 'the phone paired and reconnected with its device token')
  ok(bridge.status().phones[0]?.name === 'Smoke iPhone', 'the desktop lists the phone')

  const opened = await link.call<{ sessionId: string }>('POST', '/phone/open', { body: { cwd: '/tmp' } })
  ok(opened.sessionId === 's1', 'the phone opens a session')
  const state = await link.call<{ url: string; session: string }>('GET', '/state', { session: 's1' })
  ok(state.url === '/state' && state.session === 's1', 'a session route runs with the session header')
  const part = await link.call<{ url: string; session: string }>('GET', '/proofs/media-part?path=%2Fp%2F.gg%2Fbrowser%2Fv.mp4&offset=0&length=1', { session: 's1' })
  ok(part.url.startsWith('/proofs/media-part?') && part.session === 's1', 'recording parts run in the session')
  const refused = await link.request('POST', '/auth/logout', { session: 's1' })
  ok(refused.status === 403, 'routes off the allowlist are refused')
  const history = await link.call<{ big: string }>('GET', '/history', { session: 's1' })
  ok(history.big.length === 800_000, 'an 800 KB reply crosses the relay in chunks')

  const events: { type: string; data: unknown }[] = []
  link.subscribe('s1', (type, data) => events.push({ type, data }))
  await until(() => events.length >= 2, 'session events')
  ok(events[0]!.type === 'ready', 'the event stream starts with ready')
  ok((events[1]!.data as { text: string }).text === 'héllo 🙂', 'streamed text arrives intact')

  await bridge.unpair(bridge.status().phones[0]!.id)
  await until(() => link.status === 'unpaired', 'the phone to learn it was unpaired')
  ok(true, 'unpairing on the desktop ends the phone link')
  console.log('wire smoke passed')
} finally {
  bridge.stop()
  daemon.closeAllConnections()
  daemon.close()
  await rm(dir, { recursive: true, force: true })
}
process.exit(0)
