import { describe, expect, test } from 'bun:test'
import { AppStore } from '../store/app'
import { fromBase64 } from '../wire/bytes'
import type { Credentials } from '../wire/link'
import { imageSize } from '../ui/image-size'
import { DemoLink, type DemoClock } from './demo-link'
import { APP_PATH, CAPTAIN_PATH, SITE_PATH } from './threads'

/** A clock the test runs by hand. */
function manualClock(): DemoClock & { run(): void } {
  let jobs: { at: number; fn: () => void }[] = []
  let now = 1_000_000
  return {
    now: () => now,
    later: (ms, fn) => void jobs.push({ at: now + ms, fn }),
    run() {
      while (jobs.length) {
        jobs.sort((a, b) => a.at - b.at)
        const job = jobs.shift()!
        now = job.at
        job.fn()
      }
      jobs = []
    },
  }
}

describe('demo computer', () => {
  test("opens each thread and serves its history", async () => {
    const link = new DemoLink(manualClock())
    for (const path of [CAPTAIN_PATH, APP_PATH, SITE_PATH]) {
      const opened = await link.call<{ sessionId: string; sessionPath: string }>('POST', '/phone/open', { body: { sessionPath: path } })
      expect(opened.sessionPath).toBe(path)
      const { history } = await link.call<{ history: unknown[] }>('GET', '/history', { session: opened.sessionId })
      expect(history.length).toBeGreaterThan(0)
    }
  })

  test('a prompt streams a reply whose offsets add up', async () => {
    const clock = manualClock()
    const link = new DemoLink(clock)
    const events: { type: string; data: Record<string, unknown> }[] = []
    link.subscribe('demo:app', (type, data) => events.push({ type, data: data as Record<string, unknown> }))
    await link.call('POST', '/prompt', { session: 'demo:app', body: { text: 'hello' } })
    clock.run()
    const types = events.map((e) => e.type)
    expect(types[0]).toBe('ready')
    expect(types.slice(1, 4)).toEqual(['run_start', 'tool_call_start', 'tool_call_end'])
    expect(types.at(-1)).toBe('run_end')
    let end = 0
    for (const e of events.filter((x) => x.type === 'text_delta')) {
      expect(e.data.offset).toBe(end)
      end += (e.data.text as string).length
    }
    expect(end).toBeGreaterThan(50)
  })

  test('screenshots and posters are real PNGs', async () => {
    const link = new DemoLink(manualClock())
    const r = await link.call<{ mediaType: string; data: string }>('GET', '/image?path=%2Fx%2Fshot.png')
    expect(r.mediaType).toBe('image/png')
    expect(imageSize(fromBase64(r.data)!)).toEqual({ width: 640, height: 400 })
  })

  test("answering the site coder's question clears its request", async () => {
    const clock = manualClock()
    const link = new DemoLink(clock)
    const states: number[] = []
    link.onPlay((p) => states.push(p.requests.length))
    link.start()
    clock.run()
    await link.call('POST', '/play/answer', { body: { sessionId: 'demo:site', askId: 'ask-plan', answers: { plan: 'three' } } })
    clock.run()
    expect(states).toEqual([1, 0])
  })

  test('leaving the demo leaves a saved pairing alone', () => {
    const saves: (Credentials | null)[] = []
    const store = new AppStore({ makeLink: () => new DemoLink(manualClock()), loadCredentials: () => null, saveCredentials: (c) => saves.push(c) })
    store.startDemo(new DemoLink(manualClock()))
    expect(store.inDemo).toBe(true)
    expect(store.getState().paired?.machine.name).toBe('Demo Mac')
    return store.unpair().then(() => {
      expect(saves).toEqual([])
      expect(store.getState().paired).toBe(null)
      expect(store.inDemo).toBe(false)
    })
  })
})

describe('demo links', () => {
  test('?open= names a thread to open; anything else opens Play home', async () => {
    const { demoTarget } = await import('./threads')
    expect(demoTarget('ggcoder://demo?open=app')?.sessionPath).toBe(APP_PATH)
    expect(demoTarget('ggcoder://demo?open=captain')?.play?.project).toBe(null)
    expect(demoTarget('ggcoder://demo?open=docs')).toEqual({ cwd: expect.stringContaining('/channels/docs'), play: { channelId: 'docs', project: null } })
    expect(demoTarget('ggcoder://demo?open=new')?.sessionPath).toBeUndefined()
    expect(demoTarget('ggcoder://demo')).toBe(null)
  })
})
