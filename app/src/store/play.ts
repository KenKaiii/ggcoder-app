// Play's pure helpers, ported from the desktop (gg-app PlaySidebar.tsx, PlayView.tsx,
// PlayChannelNew.tsx, play-watch.ts, PlayApprovalToggles.tsx, CritterMark.tsx): unread counts,
// row lines, which thread a session is, watchers, approvals, and a coder's face.
import type {
  PlayAskQuestion,
  PlayChannel,
  PlayChannelState,
  PlayCoderState,
  PlayCritter,
  PlayRequest,
  PlayRiskyKind,
  PlayState,
  PlayTint,
  PlayWatch,
} from '../wire/protocol'

/** play-channels.ts's rule: one word of letters and digits joined by single dashes. */
export const CHANNEL_NAME_MAX = 10
export const CHANNEL_PROJECTS_MAX = 20
const NAME_RULE = /^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/

export function validChannelName(name: string): boolean {
  return name.length <= CHANNEL_NAME_MAX && NAME_RULE.test(name)
}

export const folderName = (path: string): string => path.split(/[\\/]/).filter(Boolean).pop() ?? path

export function samePath(a: string, b: string): boolean {
  const norm = (p: string): string => p.replace(/[\\/]+$/, '').replace(/\\/g, '/')
  return norm(a) === norm(b)
}

/** The live coder row a request belongs to, if it has one. */
function rowOf(channel: PlayChannelState, r: PlayRequest): PlayCoderState | undefined {
  if (r.project === null) return undefined
  return channel.coders.find((k) => (k.sessionPath && r.sessionPath ? k.sessionPath === r.sessionPath : k.project === r.project))
}

/** Questions on a channel's captain row: its own, and any from a coder with no live row. */
export function leadUnread(channel: PlayChannelState, requests: readonly PlayRequest[]): number {
  return requests.filter((r) => r.channelId === channel.id && !rowOf(channel, r)).length
}

/** Questions one of a channel's live coders is waiting on. */
export function coderUnread(channel: PlayChannelState, coder: PlayCoderState, requests: readonly PlayRequest[]): number {
  return requests.filter((r) => r.channelId === channel.id && rowOf(channel, r) === coder).length
}

/** A row's second line, and the mark in front of it: turning while it runs, `?` while it asks (PlaySidebar Preview). */
export interface Preview {
  text: string
  mark?: 'run' | 'ask'
}

export function leadPreview(channel: PlayChannelState, asking: boolean): Preview {
  if (asking) return { text: 'Needs you', mark: 'ask' }
  if (channel.folders.length === 0) return { text: 'Add projects to start' }
  if (channel.reading.length > 0) return { text: 'Reading projects…', mark: 'run' }
  // A coder asking makes the channel "asking", yet the rest may still be running.
  const running = channel.coders.filter((k) => k.status === 'working').length
  if (running > 0) return { text: `Leading ${running} coder${running === 1 ? '' : 's'}`, mark: 'run' }
  return channel.status === 'working' ? { text: 'Thinking', mark: 'run' } : { text: 'Idle' }
}

/** A live coder's line: its job's title, or what it's waiting on. */
export function coderPreview(coder: PlayCoderState): Preview {
  if (coder.status === 'asking') return { text: 'Needs you', mark: 'ask' }
  if (coder.status === 'queued') return { text: `Waiting: ${coder.title}` }
  return { text: coder.queued > 0 ? `${coder.title} · ${coder.queued} waiting` : coder.title, mark: 'run' }
}

export const projectCount = (n: number): string => `${n} project${n === 1 ? '' : 's'}`

/** A channel as search shows it: its captain when the channel matches, and the coders that match. */
export interface ChannelMatch {
  channel: PlayChannelState
  showLead: boolean
  coders: PlayCoderState[]
}

/**
 * Search over channels (desktop PlaySidebar): a channel matches on its name, its captain's name or
 * "team lead", and then shows whole; otherwise each coder matches on its project or "coder".
 */
export function filterChannels(channels: readonly PlayChannelState[], query: string): ChannelMatch[] {
  const q = query.trim().toLowerCase()
  return channels.flatMap((channel) => {
    const hit = !q || `${channel.name} ${channel.lead.name} team lead`.toLowerCase().includes(q)
    const coders = channel.coders.filter((k) => hit || `${folderName(k.project)} coder`.toLowerCase().includes(q))
    return hit || coders.length > 0 ? [{ channel, showLead: hit, coders }] : []
  })
}

/** What a session says about itself: its channel, and its coder's project (null: the captain). */
export type PlayAt = { channelId: string; project: string | null } | null | undefined

/** Which Play thread a session is: a channel's captain, one of its coders, or neither. */
export type PlayThread =
  | { kind: 'channel'; channel: PlayChannelState }
  | { kind: 'coder'; channel: PlayChannelState; project: string; sessionPath: string | null; coder: PlayCoderState | null }
  | null

export function playThreadOf(state: PlayState | null, cwd: string | null | undefined, sessionPath: string | null | undefined, playAt?: PlayAt): PlayThread {
  if (!state) return null
  if (playAt && !playAt.project) {
    const c = state.channels.find((x) => x.id === playAt.channelId)
    if (c) return { kind: 'channel', channel: c }
  }
  const channel = cwd ? state.channels.find((c) => samePath(cwd, c.dir)) : undefined
  if (channel) return { kind: 'channel', channel }
  const liveIn = (c: PlayChannelState): PlayCoderState | null =>
    (sessionPath && c.coders.find((k) => k.sessionPath && samePath(k.sessionPath, sessionPath))) || null
  if (playAt?.project) {
    const c = state.channels.find((x) => x.id === playAt.channelId)
    if (!c) return null
    return { kind: 'coder', channel: c, project: playAt.project, sessionPath: sessionPath ?? null, coder: liveIn(c) }
  }
  if (!sessionPath) return null
  for (const c of state.channels) {
    const coder = liveIn(c)
    if (coder) return { kind: 'coder', channel: c, project: coder.project, sessionPath, coder }
  }
  return null
}

/** Every open request, captains' and coders', with where it's from. */
export function needsYou(state: PlayState | null): { request: PlayRequest; channel: PlayChannelState; from: string }[] {
  if (!state) return []
  return state.requests.flatMap((request) => {
    const channel = state.channels.find((c) => c.id === request.channelId)
    if (!channel) return []
    return [{ request, channel, from: request.project ? folderName(request.project) : channel.lead.name }]
  })
}

// ── The thread's tray (PlayRequestsTray.tsx) ──

/** The quick answers a request offers in the tray: Approve/Reject, or a short choice's options (a risky step's Reject, This job, Allow once). */
export function quickAnswers(question: PlayAskQuestion): { label: string; value: string; primary: boolean }[] | null {
  if (question.kind === 'confirm') {
    return [
      { label: 'Reject', value: 'No', primary: false },
      { label: 'Approve', value: 'Yes', primary: true },
    ]
  }
  if (question.kind === 'choice' && question.options && question.options.length <= 3) {
    // The recommended answer goes last, where Approve sits.
    return question.options
      .map((o) => ({ label: o.label, value: o.value ?? o.label, primary: o.recommended === true }))
      .sort((a, b) => Number(a.primary) - Number(b.primary))
  }
  return null
}

/** Where a tray is: a channel's captain (project null), or one coder session. */
export interface PlayTrayPlace {
  readonly channelId: string
  readonly project: string | null
  readonly sessionPath?: string | null
}

/** The to-dos a place shows: a captain, its whole channel's; a coder, only its own session's. */
export function requestsFor(requests: readonly PlayRequest[], place: PlayTrayPlace | null): PlayRequest[] {
  if (!place) return []
  return requests.filter((r) => {
    if (r.channelId !== place.channelId) return false
    if (place.project === null) return true
    if (r.project !== place.project) return false
    return !place.sessionPath || !r.sessionPath || r.sessionPath === place.sessionPath
  })
}

/** A thread's tray: its requests, less this thread's own, which its question card above the input asks. */
export function trayRequests(requests: readonly PlayRequest[], place: PlayTrayPlace | null, sessionId: string | null): PlayRequest[] {
  return requestsFor(requests, place).filter((r) => sessionId === null || r.sessionId !== sessionId)
}

/**
 * The thread's own open Play question when its transcript holds none (`held`: the question ids it does
 * hold, open, answered or skipped), so the question card asks it and the message box answers it.
 */
export function ownRequest(requests: readonly PlayRequest[], sessionId: string | null, held: readonly string[]): PlayRequest | null {
  if (sessionId === null) return null
  return requests.find((r) => r.sessionId === sessionId && r.questions.length > 0 && !held.includes(r.askId)) ?? null
}

// ── Watchers (play-watch.ts) ──

type WatchedChannel = Pick<PlayChannel, 'folders' | 'watch' | 'projectWatch'>
export type PlayWatchAcross = boolean | 'mixed'

export function projectWatchOf(channel: WatchedChannel, folder: string): PlayWatch {
  return channel.projectWatch[folder] ?? channel.watch
}

export function allWatch(channel: WatchedChannel): { ci: PlayWatchAcross; pr: PlayWatchAcross } {
  const across = (key: keyof PlayWatch): PlayWatchAcross => {
    if (channel.folders.length === 0) return channel.watch[key]
    const on = channel.folders.filter((f) => projectWatchOf(channel, f)[key]).length
    return on === channel.folders.length ? true : on === 0 ? false : 'mixed'
  }
  return { ci: across('ci'), pr: across('pr') }
}

// ── Approvals (PlayApprovalToggles.tsx) ──

/** Each kind of risky step a coder stops for, in the desktop's order. */
export const APPROVALS: readonly { kind: PlayRiskyKind; label: string; what: string }[] = [
  { kind: 'push', label: 'Pushes', what: 'pushes' },
  { kind: 'merge', label: 'Merges', what: 'merges' },
  { kind: 'branch-delete', label: 'Branch deletes', what: 'branch deletes' },
  { kind: 'install', label: 'Installs', what: 'installs' },
  { kind: 'deps', label: 'Dependency edits', what: 'dependency edits' },
  { kind: 'env', label: '.env edits', what: '.env edits' },
]

/** The kinds a channel allows after a change (true: allowed for good, false: asks again), as the desktop saves them. */
export function withApprovals(allowed: readonly PlayRiskyKind[], allow: Partial<Record<PlayRiskyKind, boolean>>): PlayRiskyKind[] {
  return APPROVALS.map((a) => a.kind).filter((k) => allow[k] ?? allowed.includes(k))
}

// ── Faces (CritterMark.tsx dotLookFor) ──

const BODIES: readonly PlayCritter['body'][] = ['wide', 'round', 'tall', 'diamond', 'gem']
const EARS: readonly PlayCritter['ears'][] = ['cat', 'round', 'horn', 'antenna', 'none']
const EYES: readonly PlayCritter['eyes'][] = ['normal', 'close', 'big', 'wide']
/** Play's colours, without the grey a teammate can wear. */
const TINTS: readonly PlayTint[] = ['sky', 'butter', 'sage', 'sand', 'lilac', 'mint', 'peri', 'rose', 'steel', 'olive']

/** Colours close enough to pass for each other side by side. */
const KIN: readonly (readonly PlayTint[])[] = [
  ['sky', 'steel', 'peri'],
  ['sage', 'mint'],
  ['butter', 'sand'],
]
const kinOf = (t: PlayTint): readonly PlayTint[] => KIN.find((k) => k.includes(t)) ?? [t]

/** `own`, unless it is kin to `avoid`: then the next colour that isn't, so every other critter keeps its own. */
function unlike(own: PlayTint, avoid: PlayTint): PlayTint {
  const kin = kinOf(avoid)
  let i = TINTS.indexOf(own)
  while (kin.includes(TINTS[i]!)) i = (i + 1) % TINTS.length
  return TINTS[i]!
}

/**
 * A coder's face: its project's critter, fixed by its folder, never in its captain's colour family (`captain`),
 * so the two never pass for each other (CritterMark.tsx dotLookFor).
 */
export function coderCritter(project: string, captain?: PlayTint): PlayCritter {
  let h = 2166136261
  for (let i = 0; i < project.length; i++) h = Math.imul(h ^ project.charCodeAt(i), 16777619)
  const pick = <T>(list: readonly T[], salt: number): T => list[(Math.imul(h ^ salt, 2654435761) >>> 0) % list.length] as T
  const own = pick(TINTS, 29)
  return { body: pick(BODIES, 1), ears: pick(EARS, 7), eyes: pick(EYES, 13), tint: captain ? unlike(own, captain) : own }
}

/** Play's own face, before a channel opens: grey, beside the captains' tints. */
export const LEAD_CRITTER: PlayCritter = { body: 'wide', ears: 'cat', eyes: 'normal', tint: 'grey' }
