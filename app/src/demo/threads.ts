// The demo's Play room: one channel with a captain and two coders, and what each thread holds.
import type { HistoryEntry } from '../store/history'
import type { PlayChannelState, PlayRequest, PlayState, PhoneLiveSession, Proof } from '../wire/protocol'

export const DEMO_MACHINE = { name: 'Demo Mac', platform: 'darwin' }

const HOME = '/Users/demo'
export const APP = `${HOME}/code/shop-app`
export const SITE = `${HOME}/code/shop-site`
export const CHANNEL_DIR = `${HOME}/.gg/play/channels/launch`
export const CAPTAIN_PATH = `${HOME}/.gg/sessions/play/launch-captain.jsonl`
export const APP_PATH = `${HOME}/.gg/sessions/shop-app/fix-login.jsonl`
export const SITE_PATH = `${HOME}/.gg/sessions/shop-site/pricing.jsonl`
export const MEDIA = `${APP}/.gg/proof/sign-in`

const MIN = 60_000

export function demoPlay(now: number, siteAsking: boolean): PlayState {
  const launch: PlayChannelState = {
    id: 'launch',
    name: 'launch',
    lead: { name: 'Kapitan', critter: { body: 'round', ears: 'cat', eyes: 'big', tint: 'sky' } },
    folders: [APP, SITE],
    about: { [APP]: 'The shop’s iPhone and web app (React).', [SITE]: 'The marketing site (Astro).' },
    watch: { ci: true, pr: true },
    projectWatch: {},
    allowSteps: [],
    leadSessionPath: CAPTAIN_PATH,
    createdAt: new Date(now - 3 * 24 * 60 * MIN).toISOString(),
    dir: CHANNEL_DIR,
    status: siteAsking ? 'asking' : 'working',
    reading: [],
    coders: [
      { project: APP, sessionPath: APP_PATH, title: 'Fix the login error message', status: 'working', queued: 0 },
      { project: SITE, sessionPath: SITE_PATH, title: 'New pricing page', status: siteAsking ? 'asking' : 'working', queued: 1 },
    ],
  }
  const docs: PlayChannelState = {
    id: 'docs',
    name: 'docs',
    lead: { name: 'Pip', critter: { body: 'wide', ears: 'antenna', eyes: 'normal', tint: 'sage' } },
    folders: [`${HOME}/code/handbook`],
    about: {},
    watch: { ci: false, pr: true },
    projectWatch: {},
    allowSteps: [],
    createdAt: new Date(now - 9 * 24 * 60 * MIN).toISOString(),
    dir: `${HOME}/.gg/play/channels/docs`,
    status: 'idle',
    reading: [],
    coders: [],
  }
  const requests: PlayRequest[] = siteAsking
    ? [
        {
          sessionId: 'demo:site',
          channelId: 'launch',
          project: SITE,
          sessionPath: SITE_PATH,
          askId: 'ask-plan',
          questions: [
            {
              id: 'plan',
              question: 'Which plans should the pricing page show?',
              kind: 'choice',
              options: [
                { label: 'Free, Pro and Team', value: 'three', recommended: true, hint: 'Matches the app' },
                { label: 'Pro and Team only', value: 'two' },
              ],
            },
          ],
        },
      ]
    : []
  return { channels: [launch, docs], requests }
}

export function demoLive(siteAsking: boolean): PhoneLiveSession[] {
  const base = { mode: 'code' as const, chatAgent: 'general' as const, window: true, phone: false }
  return [
    { ...base, sessionId: 'demo:captain', sessionPath: CAPTAIN_PATH, cwd: CHANNEL_DIR, title: 'launch', status: 'idle', play: { channelId: 'launch', project: null } },
    { ...base, sessionId: 'demo:app', sessionPath: APP_PATH, cwd: APP, title: 'Fix the login error message', status: 'run', play: { channelId: 'launch', project: APP } },
    { ...base, sessionId: 'demo:site', sessionPath: SITE_PATH, cwd: SITE, title: 'New pricing page', status: siteAsking ? 'ask' : 'run', play: { channelId: 'launch', project: SITE } },
  ]
}

export function demoProof(now: number): Proof {
  return {
    id: 'sign-in',
    title: 'Sign-in shows the right error',
    stage: 'partial',
    target: 'web',
    createdAt: new Date(now - 9 * MIN).toISOString(),
    updatedAt: new Date(now - 8 * MIN).toISOString(),
    cwd: APP,
    plan: ['Open /login', 'Sign in with the test account', 'Try a wrong password', 'Sign out'],
    steps: [
      { title: 'Open /login', status: 'pass', evidence: [0] },
      { title: 'Sign in with the test account', status: 'pass', detail: 'Landed on /dashboard' },
      { title: 'Try a wrong password', status: 'fail', detail: 'The banner flashed, then the page reloaded' },
      { title: 'Sign out', status: 'skipped' },
    ],
    summary: 'Signing in works; the wrong-password banner disappears on the redirect.',
    evidence: [
      { kind: 'image', path: `${MEDIA}/login.png`, mediaType: 'image/png', width: 1280, height: 800, label: 'The login page' },
      { kind: 'video', path: `${MEDIA}/wrong-password.mp4`, mediaType: 'video/mp4', poster: `${MEDIA}/wrong-password.jpg`, durationMs: 14_000, width: 1280, height: 800 },
    ],
    reportPath: `${MEDIA}/report.html`,
  }
}

/** Each thread's saved transcript, as GET /history returns it. */
export function demoHistory(sessionPath: string | null, now: number): HistoryEntry[] {
  const at = (minutesAgo: number) => now - minutesAgo * MIN
  if (sessionPath === CAPTAIN_PATH) {
    return [
      { role: 'user', text: 'Get the shop ready for Friday’s launch: the login bug in the app, and a pricing page on the site.', at: at(42) },
      {
        role: 'assistant',
        text: 'On it. I split it in two:\n\n1. **shop-app**: the wrong-password message disappears before you can read it.\n2. **shop-site**: a new `/pricing` page that matches the app’s plans.\n\nBoth coders have their jobs.',
        at: at(41),
      },
      {
        role: 'user',
        text: 'Reply from shop-app:\n\nFound it: `setError` ran after the redirect. Fixed and tested; a Proof is attached in the thread.',
        at: at(12),
        play: { kind: 'reply', from: 'shop-app', project: APP, sessionPath: APP_PATH },
      },
      {
        role: 'assistant',
        text: 'The login fix is in. Here’s where things stand:\n\n| Project | Job | State |\n|---|---|---|\n| shop-app | Login error | Proof: partly passed |\n| shop-site | Pricing page | Waiting on you |\n\n```mermaid\nflowchart LR\n  Login[Login fix] --> Review\n  Pricing[Pricing page] --> Review\n  Review --> Launch\n```',
        at: at(11),
      },
      { role: 'assistant', text: '', prCard: { owner: 'demo', repo: 'shop-app', number: 128, url: 'https://github.com/demo/shop-app/pull/128' } },
    ]
  }
  if (sessionPath === APP_PATH) {
    return [
      {
        role: 'user',
        text: 'Fix the login error message: a wrong password shows a banner for a split second, then it’s gone.',
        at: at(40),
        play: { kind: 'message', from: 'Kapitan', title: 'Fix the login error message' },
      },
      {
        role: 'assistant',
        text: '',
        tools: {
          calls: [
            { id: 'a1', name: 'grep', args: { pattern: 'setError', path: 'src' }, isError: false, result: 'src/auth/login.ts:31:  setError("Wrong password")\nsrc/auth/login.ts:44:  setError(null)', at: at(39) },
            { id: 'a2', name: 'read', args: { path: 'src/auth/login.ts' }, isError: false, result: 'export async function login(form) {\n  const ok = await api.signIn(form)\n  navigate("/dashboard")\n  if (!ok) setError("Wrong password")\n}', at: at(39) },
            { id: 'a3', name: 'bash', args: { command: 'pnpm test auth' }, isError: true, result: '✓ signs in (42ms)\n✓ rejects a bad password (12ms)\n✗ shows the error message\n\n  Expected banner "Wrong password", found none\n\n2 passed, 1 failed', at: at(38) },
          ],
        },
      },
      {
        role: 'assistant',
        text: '## What’s wrong\n\nThe banner is set **after** `navigate()`, so the page has already moved on.\n\n```ts title=src/auth/login.ts\nexport async function login(form) {\n  const ok = await api.signIn(form)\n  if (!ok) {\n    setError("Wrong password")\n    return\n  }\n  navigate("/dashboard")\n}\n```\n\nRetries back off as $t_n = 2^n \\cdot t_0$, capped at $\\frac{T}{2}$.',
        at: at(30),
      },
      {
        role: 'assistant',
        text: '',
        tools: {
          calls: [
            { id: 'a4', name: 'edit', args: { path: 'src/auth/login.ts' }, isError: false, result: 'ok', at: at(29) },
            { id: 'a5', name: 'bash', args: { command: 'pnpm test auth' }, isError: false, result: '✓ signs in (40ms)\n✓ rejects a bad password (11ms)\n✓ shows the error message (18ms)\n\n3 passed', at: at(28) },
            { id: 'a6', name: 'proof', args: {}, isError: false, result: 'ok', at: at(9) },
          ],
          turnMs: 31 * MIN,
        },
      },
      { role: 'assistant', text: '', proof: demoProof(now) },
      {
        role: 'assistant',
        text: 'Tests pass. The Proof shows one step still failing in the real browser: the page reloads on submit. Next, try this:\n\n```prompt\nStop the login form from reloading the page on submit, then run the Proof again.\n```',
        at: at(8),
      },
    ]
  }
  if (sessionPath === SITE_PATH) {
    return [
      {
        role: 'user',
        text: 'Add a /pricing page that matches the app’s plans.',
        at: at(35),
        play: { kind: 'message', from: 'Kapitan', title: 'New pricing page' },
      },
      {
        role: 'assistant',
        text: 'Plans in the app today, per month:\n\n```chart\ntype: bar\ntitle: Monthly price\nunit: USD\nplan,Price\nFree,0\nPro,12\nTeam,29\n```\n\nBefore I build it, I need one answer from you.',
        at: at(33),
      },
    ]
  }
  return []
}

/** The site coder's open question, as `ready` lists it. */
export const SITE_ASK = {
  id: 'ask-plan',
  questions: [
    {
      id: 'plan',
      question: 'Which plans should the pricing page show?',
      kind: 'choice',
      options: [
        { label: 'Free, Pro and Team', value: 'three', recommended: true, hint: 'Matches the app' },
        { label: 'Pro and Team only', value: 'two' },
      ],
    },
  ],
}

/** A streamed reply to whatever you send in the demo. */
export function demoReply(text: string): string {
  const said = text.trim().split('\n')[0]!.slice(0, 80)
  return `This is the demo, so nothing ran on a computer, but here’s how a reply looks.\n\nYou said: *${said}*\n\n- A reply arrives whole, as the working line leaves\n- Code, tables, charts, diagrams and math all draw here\n\n\`\`\`ts\nconst answer = 42\n\`\`\``
}

/** `ggcoder://demo?open=…`: a thread to open as the demo starts (for screenshots on the Simulator). */
export function demoTarget(url: string): { sessionPath?: string; cwd: string; play?: { channelId: string; project: string | null } } | null {
  const open = new URLSearchParams(url.includes('?') ? url.slice(url.indexOf('?') + 1) : '').get('open')
  if (open === 'docs') return { cwd: `${HOME}/.gg/play/channels/docs`, play: { channelId: 'docs', project: null } }
  if (open === 'new') return { cwd: APP }
  if (open === 'captain') return { sessionPath: CAPTAIN_PATH, cwd: CHANNEL_DIR, play: { channelId: 'launch', project: null } }
  if (open === 'app') return { sessionPath: APP_PATH, cwd: APP, play: { channelId: 'launch', project: APP } }
  if (open === 'site') return { sessionPath: SITE_PATH, cwd: SITE, play: { channelId: 'launch', project: SITE } }
  return null
}
