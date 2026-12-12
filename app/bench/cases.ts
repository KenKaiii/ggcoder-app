// Bench cases over one copy of src: `root` is this tree, or a worktree of the base commit for `ab`.
import { CHART, MERMAID, TEX, commits, longParagraph, reply } from './fixtures'

export async function casesFor(root: string, suffix = '') {
  const parse = await import(`${root}/markdown/parse.ts`)
  const streaming = await import(`${root}/markdown/streaming-markdown.ts`)
  const prose = await import(`${root}/markdown/prose.ts`)
  const collapse = await import(`${root}/markdown/collapse.ts`)
  const mermaid = await import(`${root}/markdown/mermaid.ts`)
  const chart = await import(`${root}/markdown/chart/chat-chart.ts`)
  const tex = await import(`${root}/markdown/tex.ts`)
  const session = await import(`${root}/store/session.ts`)
  const types = await import(`${root}/store/types.ts`)
  const history = await import(`${root}/store/history.ts`)
  const crypto = await import(`${root}/wire/crypto.ts`)
  const critter = await import(`${root}/ui/dot-critter.ts`)
  const turn = await import(`${root}/store/turn.ts`)
  const notice = await import(`${root}/store/notice-copy.ts`)
  const planSteps = await import(`${root}/store/plan-steps.ts`)
  const splash = await import(`${root}/ascii/splash.ts`)
  const heat = await import(`${root}/ascii/heat.ts`)
  const title = await import(`${root}/ascii/title.ts`)
  const chatRows = await import(`${root}/screens/chat/chat-rows.ts`).catch(() => null)

  // The chat's pass over its items after each event (Chat.tsx rowsFor, before chat-rows.ts existed).
  const legacyRows = (items: any[], queue: any[], running: boolean, kenRunning: boolean) => {
    const rows: any[] = []
    const markers = turn.timeMarkers(items, 5_000_000)
    const finals = turn.finalReplies(items, running)
    const worked = turn.workedLines(items, finals)
    const errorId = notice.activeChatErrorId(items)
    const outcomes = planSteps.planOutcomes(items)
    const queueIds = turn.queueIdsForBubbles(items, queue)
    const withheld = turn.withheldReplies(items, running, kenRunning)
    for (const item of items) {
      if (withheld.has(item.id)) continue
      const label = markers.get(item.id)
      if (label) rows.push({ type: 'time', key: `t${item.id}`, data: { label } })
      const t = finals.has(item.id) ? { worked: worked.get(item.id), at: finals.get(item.id) } : undefined
      if (item.kind === 'tools' && (t === undefined || item.endedAt === undefined)) continue
      rows.push({ type: item.kind, key: String(item.id), data: { item, turn: t, extra: item.kind === 'error' ? { errorActive: item.id === errorId } : outcomes.get(item.id) ?? queueIds.get(item.id) } })
    }
    return rows
  }
  const chatPass = () => {
    const cache = chatRows ? new chatRows.RowsCache() : null
    return (v: any) => (cache ? cache.update(v.items, v.queued.messages, v.running, v.kenRunning, 0, 0) : legacyRows(v.items, v.queued.messages, v.running, v.kenRunning))
  }

  // What one streaming commit costs the chat row: rows.tsx + Markdown.tsx, minus React.
  const blockText = (b: any): string =>
    b.type === 'code' ? b.text : b.type === 'table' ? b.rows.map((r: string[]) => r.join(' ')).join('\n') : b.type === 'image' ? b.alt : b.type === 'rule' ? '---' : b.type === 'math' ? b.tex : parse.runsText(b.runs)
  const renderCommit = (text: string) => {
    const blocks = parse.parseBlocks(streaming.displayStreamingMarkdown(text))
    const n = collapse.visibleBlockCount(blocks.map(blockText))
    const segs = prose.segmentBlocks(blocks.slice(0, n)).map((s: any) => (s.kind === 'prose' ? { ...s, runs: prose.proseRuns(s.blocks) } : s))
    return segs.length
  }

  const typical = commits(reply(4000), 24)
  const long = commits(reply(16000), 24)
  const para = commits(longParagraph(6000), 24)

  // A long session: 400 rows of history, then a run of 1500 deltas with tool calls.
  const historyEntries = Array.from({ length: 400 }, (_, i) =>
    i % 3 === 0 ? { role: 'user', text: `question ${i}`, at: i } : i % 3 === 1 ? { role: 'assistant', text: reply(1500), at: i } : { role: 'assistant', text: '', tools: { calls: [{ id: `h${i}`, name: 'bash', args: { command: 'ls' }, isError: false, result: 'ok', at: i }] } },
  )
  const events: { type: string; data: unknown }[] = [{ type: 'run_start', data: {} }]
  const text = reply(12000)
  for (let i = 0, k = 0; i < text.length; i += 8, k++) {
    events.push({ type: 'text_delta', data: { text: text.slice(i, i + 8) } })
    if (k % 200 === 199) {
      events.push({ type: 'tool_call_start', data: { toolCallId: `t${k}`, name: 'read', args: { path: 'a.ts' } } })
      events.push({ type: 'tool_call_end', data: { toolCallId: `t${k}`, isError: false, result: 'x'.repeat(200) } })
    }
  }
  events.push({ type: 'run_end', data: {} })

  // A live run on a long session: 800 rows of history, 600 deltas, a tool call every 100.
  const bigHistory = Array.from({ length: 800 }, (_, i) => ({ ...historyEntries[i % 400]!, at: i * 60_000 }))
  const liveEvents: { type: string; data: unknown }[] = [{ type: 'run_start', data: {} }]
  for (let k = 0; k < 600; k++) {
    liveEvents.push({ type: 'text_delta', data: { text: 'some words ' } })
    if (k % 100 === 99) {
      liveEvents.push({ type: 'tool_call_start', data: { toolCallId: `c${k}`, name: 'bash', args: { command: 'ls' } } })
      liveEvents.push({ type: 'tool_call_end', data: { toolCallId: `c${k}`, isError: false, result: 'ok' } })
    }
  }
  const bigStart = session.withHistory(types.emptySession('s'), history.itemsFromHistory(bigHistory))

  const key = new Uint8Array(32).fill(7)
  const nonce = new Uint8Array(24).fill(3)
  const smallMsg = { k: 'event', s: 'sess', type: 'text_delta', data: { text: 'Hello there, here is some streamed text ✓ ' } }
  const bigMsg = { k: 'resp', id: 'r1', body: { history: historyEntries } }
  const smallBox = crypto.seal(key, 'h2c', smallMsg, nonce)
  const bigBox = crypto.seal(key, 'h2c', bigMsg, nonce)

  const critterLook = { body: 'round', ears: 'cat', eyes: 'big', tint: 'sky' }
  const { RelayRoom } = await import(`${root}/../../relay/src/room.ts`)
  const relayCase = (count: number) => ({
    name: `relay-forward-${count}${suffix}`,
    setup: () => {
      let reads = 0
      const sent: string[] = []
      const socket = (role: string, id: number) => {
        const data = JSON.stringify({ role, id: String(id), authed: true, openedAt: 0 })
        return { attachment: () => { reads++; return JSON.parse(data) }, send: (text: string) => sent.push(`${id}:${text}`) }
      }
      const hosts = [socket('host', 0)]
      const clients = Array.from({ length: count }, (_, i) => socket('client', i + 1))
      const all = [...hosts, ...clients]
      const room = new RelayRoom({ sockets: (role?: string) => role === 'host' ? hosts : role === 'client' ? clients : all })
      return async (ctx: any) => {
        reads = sent.length = 0
        await room.message(clients[0], '{"t":"msg","d":"request"}')
        await room.message(hosts[0], '{"t":"to","c":"1","d":"response"}')
        ctx.metric('attachment_reads', reads)
        return sent.join('|')
      }
    },
    fn: (ctx: any) => ctx.state(ctx),
    check: (out: string) => out === '0:{"t":"from","c":"1","d":"request"}|1:{"t":"msg","d":"response"}',
  })
  const s = suffix
  return [
    relayCase(1), relayCase(32),
    { name: `chat-subscriptions-800rows${s}`, fn: (ctx: any) => {
        let v = bigStart
        let current = { key: 's', view: v }
        const subscribers = Array.from({ length: 3 }, () => chatRows?.createChatSelector?.() ?? ((x: any) => x))
        const last = subscribers.map(select => select(current))
        const pass = chatPass()
        let changes = 0, visible = 0, questions = 0
        for (const [i, event] of [...liveEvents, { type: 'run_end', data: {} }].entries()) {
          const prev = v
          v = session.reduceSession(v, event, 1000 + i)
          if (prev !== v) current = { ...current, view: v }
          if (chatRows?.createChatSelector ? prev.planReview !== v.planReview || prev.mcpElicit !== v.mcpElicit : prev !== v) changes++
          subscribers.forEach((select, j) => {
            const next = select(current)
            if (last[j] === next) return
            last[j] = next
            changes++
            const items = next.view.items
            if (j === 0) {
              const built = pass(next.view)
              if (built) visible = built.rows.filter((r: any) => r.type === 'assistant').length
            } else if (j === 1) questions = items.flatMap((it: any) => it.kind === 'ask' ? [it.prompt.id] : []).length
            else if (items.some((it: any) => it.kind === 'ask' && !it.sent && !it.cancelled)) questions++
          })
        }
        ctx.metric('changed_snapshots', changes)
        return [visible - bigStart.items.filter((it: any) => it.kind === 'assistant').length, questions, last.every(x => x.view === v), v.running]
      }, check: (out: unknown) => JSON.stringify(out) === '[6,0,true,false]' },
    { name: `stream-reply-4k${s}`, fn: () => typical.reduce((n, t) => n + renderCommit(t), 0) },
    { name: `stream-reply-16k${s}`, fn: () => long.reduce((n, t) => n + renderCommit(t), 0) },
    { name: `stream-paragraph-6k${s}`, fn: () => para.reduce((n, t) => n + renderCommit(t), 0) },
    { name: `parse-reply-16k${s}`, budget: { p50: "1ms" }, fn: () => JSON.stringify(parse.parseBlocks(reply(16000))).length },
    { name: `session-run-1500-deltas${s}`, fn: () => {
        let v = session.withHistory(types.emptySession('s'), history.itemsFromHistory(historyEntries))
        events.forEach((e, i) => (v = session.reduceSession(v, e, 1000 + i)))
        return v.items.length + ':' + v.items[v.items.length - 2]?.text?.length
      } },
    { name: `chat-live-run-800rows${s}`, budget: { p50: "5ms" }, fn: () => {
        let v = bigStart
        const pass = chatPass()
        let built = 0
        liveEvents.forEach((e, i) => {
          v = session.reduceSession(v, e, 1000 + i)
          if (pass(v)) built++
        })
        return built
      }, hash: false },
    { name: `open-chat-800rows${s}`, budget: { p50: "2ms" }, fn: () => {
        const v = session.withHistory(types.emptySession('s'), history.itemsFromHistory(bigHistory))
        const rows = chatPass()(v)
        let n = 0
        for (let i = v.items.length - 1, warm = 24; i >= 0 && warm > 0; i--) {
          const it = v.items[i]
          if (it.kind !== 'assistant') continue
          warm--
          n += parse.parseBlocks(it.text).length
        }
        return n + (rows ? 1 : 0)
      } },
    { name: `history-400${s}`, fn: () => history.itemsFromHistory(historyEntries).length },
    { name: `wire-open-small${s}`, fn: () => JSON.stringify(crypto.openBox(key, 'h2c', smallBox)).length },
    { name: `wire-seal-small${s}`, fn: () => crypto.seal(key, 'h2c', smallMsg, nonce).c.length },
    { name: `wire-open-history${s}`, fn: () => (crypto.openBox(key, 'h2c', bigBox) as any).body.history.length },
    { name: `wire-seal-history${s}`, fn: () => crypto.seal(key, 'h2c', bigMsg, nonce).c.length },
    { name: `critter-frame${s}`, budget: { p50: "300µs" }, fn: (ctx: any) => {
        let n = 0
        for (let f = 0; f < 11; f++) n += critter.placeDots(critter.dotFrame(critterLook, 40, 'working', f * 0.09, false), 40, '#58a6ff', 4, 9).length
        for (let f = 0; f < 11; f++) n += critter.placeDots(critter.dotFrame(critterLook, 20, 'idle', f * 0.09, false), 20, '#58a6ff', 2, 5).length
        return n
      } },
    { name: `splash-build${s}`, budget: { p50: "1.5ms" }, fn: () => splash.splashFrames().settled },
    { name: `splash-60-frames${s}`, setup: () => splash.splashFrames(), fn: (ctx: any) => {
        const f = ctx.state
        const h = heat.createAsciiHeat()
        let n = 0
        for (let i = 0; i < 60; i++) {
          const { text } = splash.clipAt(f.out, i / 60, splash.SPLASH_OUT_S + 0.4)
          n += heat.heatRuns(text, heat.stepAsciiHeat(text, h, 1 / 60)).length
        }
        return n
      } },
    { name: `title-60-frames${s}`, fn: () => {
        const t = title.asciiTitle('Settings')
        const h = heat.createAsciiHeat()
        let n = 0
        for (let i = 0; i < 60; i++) {
          const { text } = t.step(0.05)
          n += heat.heatRuns(heat.solidShades(text), heat.stepAsciiHeat(text, h, 0.05)).length
        }
        return n
      } },
    { name: `mermaid-layout${s}`, fn: () => JSON.stringify(mermaid.layoutMermaid(MERMAID)).length },
    { name: `chart-parse-365${s}`, fn: () => JSON.stringify(chart.parseChart(CHART, 'chart')).length },
    { name: `tex${s}`, fn: () => TEX.map((t) => tex.texToText(t)).join('|') },
  ]
}
