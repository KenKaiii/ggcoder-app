// The chat's notice wording, ported from the desktop (gg-app/src: HookNotice,
// CompactionNotice, SubAgentFeed, PlanDecisionNotice, SecurityNotice, tool-format,
// critter-sprites, CritterMark, TranscriptRow); change both together.
import type { PlayCritter, PlayCritterBody, PlayCritterEars, PlayCritterEyes, PlayTint } from '../wire/protocol'
import type { HookKind, SubAgentLine } from './types'

/** Where a critter row stands: drives the mark's motion and the text's grey. */
export type CritterTone = 'working' | 'done' | 'failed' | 'stopped'

/** Small stable string hash (FNV-1a): a line keeps its critter and wording across renders and reloads. */
export function hashKey(key: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** The desktop's critter roster, in order (critter-sprites.ts CRITTERS). */
export const CRITTER_IDS = ['bee', 'fox', 'cat', 'owl', 'frog', 'robot', 'ghost', 'shroom', 'wizard', 'knight', 'builder', 'crab', 'axolotl', 'dino', 'slime', 'penguin', 'bunny', 'capybara', 'alien'] as const

const CRITTER_FOR_AGENT: Readonly<Record<string, string>> = {
  bee: 'bee',
  owl: 'owl',
  worker: 'builder',
  researcher: 'wizard',
  auditor: 'knight',
  skeptic: 'cat',
  'control-verifier': 'robot',
}

/** A named agent gets its own critter when free; otherwise the key picks a start and the first free one wins. */
export function pickCritter(agentName: string | undefined, key: string, taken: ReadonlySet<string>): string {
  const preferred = agentName ? CRITTER_FOR_AGENT[agentName] : undefined
  if (preferred && !taken.has(preferred)) return preferred
  const start = hashKey(key) % CRITTER_IDS.length
  for (let step = 0; step < CRITTER_IDS.length; step++) {
    const candidate = CRITTER_IDS[(start + step) % CRITTER_IDS.length]!
    if (!taken.has(candidate)) return candidate
  }
  return preferred ?? CRITTER_IDS[start]!
}

export const BODIES: readonly PlayCritterBody[] = ['wide', 'round', 'tall', 'diamond', 'gem']
export const EARS: readonly PlayCritterEars[] = ['cat', 'round', 'horn', 'antenna', 'none']
export const EYES: readonly PlayCritterEyes[] = ['normal', 'close', 'big', 'wide']
/** Play's colours without grey, in the desktop's order (dot-critter.ts TINT_FALLBACK). */
export const TINTS: readonly PlayTint[] = ['sky', 'butter', 'sage', 'sand', 'lilac', 'mint', 'peri', 'rose', 'steel', 'olive']

/** A critter id's dot-matrix look and colour (CritterMark.tsx dotLookFor). */
export function dotLookFor(id: string): PlayCritter {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  const pick = <T,>(list: readonly T[], salt: number): T => list[(Math.imul(h ^ salt, 2654435761) >>> 0) % list.length] as T
  return { body: pick(BODIES, 1), ears: pick(EARS, 7), eyes: pick(EYES, 13), tint: pick(TINTS, 29) }
}

/** Ken's critter (KenPowerBanner.tsx KEN_CRITTER). */
export const KEN_CRITTER = 'wizard'

// ── hooks ──

/** Why a verification hook fired, when it isn't the plain pre-final run. */
export type VerificationReason = 'recheck' | 'check_review'

export const HOOK_LINES = {
  /** Pre-final review of the answer. */
  ideal: [
    'A critter is giving the answer one more look…',
    'A critter is reviewing the work before it ships…',
    'A critter is double-checking the answer…',
    'A critter is sniffing out anything missed…',
    'A critter is inspecting the work before handing it over…',
  ],
  /** Pre-final run of the project's own checks. */
  verification: [
    "A critter is running the project's checks…",
    'A critter is testing the work before finishing…',
    'A critter is putting the changes through the checks…',
    'A critter is making sure the checks pass…',
    'A critter is kicking the tires before finishing…',
  ],
  /** Code changed after it was verified, so the checks run again. */
  recheck: [
    'A critter is re-checking the latest changes…',
    'A critter is checking the new edits again…',
    'A critter is re-running the checks on the fresh edits…',
    'A critter is double-checking what changed since the last check…',
    'A critter is giving the new edits another test…',
  ],
  /** Tests or check config were edited, so they get reviewed. */
  check_review: [
    'A critter is reviewing the changes to the tests…',
    "A critter is making sure the tests weren't weakened…",
    'A critter is inspecting the edited checks…',
    'A critter is sniffing the test changes for shortcuts…',
    'A critter is looking over the changed tests and checks…',
  ],
  loop_break: [
    'A critter is breaking up a stuck loop…',
    'A critter is pulling the agent out of a circle…',
    'A critter is steering out of a rut…',
    'A critter is stopping the loop and rethinking…',
    'A critter is trying a new path out of the loop…',
  ],
  /** After compaction, back to the original request. */
  regrounding: [
    'A critter is re-reading the original request…',
    'A critter is getting its bearings after the cleanup…',
    'A critter is checking the plan after compaction…',
    'A critter is retracing the original request…',
    'A critter is finding its place again after compaction…',
  ],
} as const satisfies Record<HookKind | VerificationReason, readonly string[]>

export function describeHook(hook: HookKind, variantKey: string, verificationReason?: VerificationReason): string {
  const lines = HOOK_LINES[hook === 'verification' && verificationReason ? verificationReason : hook]
  return lines[hashKey(variantKey) % lines.length] ?? ''
}

// ── compaction ──

export const COMPACTION_LINES = {
  running: [
    'A critter is munching on the context…',
    'A critter is chewing through old messages…',
    'A critter is stuffing the context into its cheeks…',
    'A critter is sorting through the pile…',
    'A critter is tidying up the context…',
  ],
  done: [
    'A critter ate {from} messages and spat out {to}',
    'A critter chewed {from} messages down to {to}',
    'A critter packed {from} messages into {to}',
    'A critter tidied {from} messages into {to}',
    'A critter squished {from} messages down to {to}',
  ],
  /** Done, but the counts weren't recorded (older resumed sessions). */
  doneNoCounts: [
    'A critter ate the old messages',
    'A critter chewed the context down',
    'A critter packed the context away',
    'A critter tidied up the context',
    'A critter squished the context down',
  ],
} as const satisfies Record<string, readonly string[]>

export function describeCompaction(status: 'running' | 'done', variantKey: string, originalCount?: number, newCount?: number): string {
  const pick = (lines: readonly string[]): string => lines[hashKey(variantKey) % lines.length] ?? ''
  if (status === 'running') return pick(COMPACTION_LINES.running)
  if (originalCount == null || newCount == null) return pick(COMPACTION_LINES.doneNoCounts)
  return pick(COMPACTION_LINES.done).replace('{from}', String(originalCount)).replace('{to}', String(newCount))
}

// ── sub-agents ──

type CritterLines = Readonly<{ one: readonly string[]; many: readonly string[] }>

export const CRITTER_LINES = {
  launched: {
    one: [
      'Sent a critter off to help…',
      'A critter is on the case…',
      'Summoned a critter to dig in…',
      'One critter, reporting for duty…',
      'A critter scurried off to work…',
    ],
    many: [
      'Launched {n} critters to dig in…',
      '{n} critters are on the case…',
      'Summoned {n} critters to help…',
      'Sent {n} critters off to work…',
      '{n} critters scurried off to dig in…',
    ],
  },
  /** Some have finished: `{n}` is how many are still working. */
  stillWorking: {
    one: [
      'One critter is still on the case…',
      'One critter is still digging in…',
      'One critter is still hard at work…',
      'One critter is still at it…',
      'One critter is still busy…',
    ],
    many: [
      '{n} critters are still on the case…',
      '{n} critters are still digging in…',
      '{n} critters are still hard at work…',
      '{n} critters are still at it…',
      '{n} critters are still busy…',
    ],
  },
  succeeded: {
    one: [
      'The critter is back with the goods',
      'The critter finished the job',
      'Mission complete, the critter is home',
      'The critter wrapped things up',
      'The critter came back successful',
    ],
    many: [
      'The critters are back with the goods',
      'All {n} critters finished the job',
      'Mission complete, the critters are home',
      'The critters wrapped things up',
      'Every critter came back successful',
    ],
  },
  failed: {
    one: [
      'The critter failed…',
      'The critter ran into trouble',
      'The critter tripped up',
      "The critter didn't make it back",
      "The critter couldn't finish",
    ],
    many: [
      '{n} critters failed…',
      '{n} critters ran into trouble',
      '{n} critters tripped up',
      "{n} critters didn't make it back",
      "{n} critters couldn't finish",
    ],
  },
  /** Some came back, some didn't: `{n}` is how many failed. */
  someFailed: {
    one: [
      'One critter failed…',
      'One critter ran into trouble',
      'One critter tripped up',
      "One critter didn't make it back",
      "One critter couldn't finish",
    ],
    many: [
      '{n} critters failed…',
      '{n} critters ran into trouble',
      '{n} critters tripped up',
      "{n} critters didn't make it back",
      "{n} critters couldn't finish",
    ],
  },
  calledBack: {
    one: [
      'The critter was called back',
      'The critter was sent home early',
      'The critter stopped early',
      'Recalled the critter',
      'The critter packed up early',
    ],
    many: [
      'The critters were called back',
      'The critters were sent home early',
      'The critters stopped early',
      'Recalled {n} critters',
      'The critters packed up early',
    ],
  },
} as const satisfies Record<string, CritterLines>

export interface CritterSummary {
  text: string
  tone: CritterTone
}

/** The one-line summary of a delegation group, worded from its first call id. */
export function summarizeCritters(agents: readonly SubAgentLine[], aborted = false): CritterSummary {
  const variant = hashKey(agents[0]?.toolCallId ?? '')
  const say = (lines: CritterLines, n: number): string => {
    const list = n === 1 ? lines.one : lines.many
    return (list[variant % list.length] ?? '').replace('{n}', String(n))
  }
  const total = agents.length
  if (aborted) return { text: say(CRITTER_LINES.calledBack, total), tone: 'stopped' }
  const working = agents.filter((a) => a.status === 'running').length
  if (working === total) return { text: say(CRITTER_LINES.launched, total), tone: 'working' }
  if (working > 0) return { text: say(CRITTER_LINES.stillWorking, working), tone: 'working' }
  const failed = agents.filter((a) => a.status === 'error').length
  if (failed === 0) return { text: say(CRITTER_LINES.succeeded, total), tone: 'done' }
  const lines = failed === total ? CRITTER_LINES.failed : CRITTER_LINES.someFailed
  return { text: say(lines, failed), tone: 'failed' }
}

/** The group's critter: a named agent's own, else one picked from its first call id. */
export function subAgentCritter(agents: readonly SubAgentLine[]): string {
  const first = agents[0]
  return pickCritter(first?.agentName, first?.toolCallId ?? '', new Set())
}

// ── plan decisions ──

/** What you did with a reviewed plan (the phone's `revise` is the desktop's `feedback`). */
export type PlanDecision = 'accepted' | 'feedback' | 'rejected'

const PLAN_DECISION_LINES: Readonly<Record<PlanDecision, readonly string[]>> = {
  accepted: [
    'Plan accepted. The critters are building it',
    'Plan locked in. A critter took it to the workbench',
    'Plan approved. Building it step by step',
    'Plan accepted. Critters rolling up their sleeves',
  ],
  feedback: [
    'Feedback sent. A critter is redrafting the plan',
    'Back to the drawing board with your notes',
    'Notes delivered. The plan is getting a rewrite',
  ],
  rejected: ['Plan rejected. Nothing was built', 'Plan shelved. The critters await new orders'],
}

export function describePlanDecision(decision: PlanDecision, variantKey: string): string {
  const lines = PLAN_DECISION_LINES[decision]
  return lines[hashKey(variantKey) % lines.length] ?? ''
}

// ── Play: who a message is from ──

/** The words before the sender's face and name; each ends ready for the name. */
export const PLAY_FROM_LINES = {
  message: ['Message from', 'Note from', 'Word from', 'Sent by', 'Passed along by'],
  reply: ['Reply from', 'Answer from', 'Report from', 'Word back from', 'Heard back from'],
} as const

export function playFromCopy(kind: 'message' | 'reply', variantKey: string): string {
  const lines = PLAY_FROM_LINES[kind === 'reply' ? 'reply' : 'message']
  return lines[hashKey(variantKey) % lines.length] ?? ''
}

// ── safety blocks ──

const SAFETY_RULES: Record<string, string> = {
  'malicious-package': 'known malware',
  'known-vulnerability': 'serious known flaw',
  'release-age': 'too new to trust yet',
  typosquat: 'lookalike name',
  'provenance-downgrade': 'unsigned release',
  'secret-exfil': 'would send secrets',
  'secret-literal-exfil': 'would send a key',
  'exfil-host': 'data-collection site',
  'dns-exfil': 'would leak data',
  'ai-cli-bypass': 'AI tool, safety off',
  'auto-run-config': 'turns on auto-run',
  'gg-auth-write': 'your login file',
  'pipe-to-shell': 'runs downloaded code',
  'reverse-shell': 'remote control',
  'lookalike-host': 'lookalike address',
  'terminal-tricks': 'hidden characters',
  'installed-malware': 'infected package',
}

export function safetyRuleReason(rule: string): string {
  return SAFETY_RULES[rule] ?? 'safety rule'
}

/** 'Blocked for safety: lookalike name · reqeusts ×2'. */
export function describeSecurityBlock(rule: string, target: string, count = 1): string {
  const lead = rule === 'installed-malware' ? 'Infected package in this project, replacing it' : `Blocked for safety: ${safetyRuleReason(rule)}`
  const text = target ? `${lead} \u00b7 ${target}` : lead
  return count > 1 ? `${text} \u00d7${count}` : text
}

// ── Ken and autopilot ──

const ALL_CLEAR_VARIATIONS = [
  'All clear. Looks good to me.',
  'Checks out. Nothing left to flag.',
  'Nice, this holds up. Nothing more from me.',
  "Solid work. I've got no notes.",
  'Yep, that covers it. All good.',
  'Looks right to me — ship it.',
  'Clean pass. Nothing to add here.',
  'That does the job. No complaints.',
  'Good to go, no issues found.',
  'This holds together. All clear.',
] as const

function stableIndex(seed: string, modulo: number): number {
  return hashKey(seed) % modulo
}

/** Autopilot Ken's 'all clear', rotated so the review loop doesn't repeat itself. */
export function allClearCopy(seed: string | undefined, fallbackId: number): string {
  const index = seed ? stableIndex(seed, ALL_CLEAR_VARIATIONS.length) : fallbackId % ALL_CLEAR_VARIATIONS.length
  return ALL_CLEAR_VARIATIONS[index]!
}

export type AutopilotPhase = 'prompted' | 'done' | 'human' | 'capped' | 'plan_approved'

/** What Ken says for each autopilot verdict (TranscriptRow.tsx `autopilot`), as markdown. */
export function autopilotCopy(phase: AutopilotPhase, id: number, reason?: string, body?: string, seed?: string): string {
  const why = reason?.trim()
  switch (phase) {
    case 'prompted':
      return body?.trim() ? `Sending GG Coder back in:\n\n${body.trim()}` : 'Sending GG Coder back in for another pass.'
    case 'done':
      return [allClearCopy(seed, id), why].filter(Boolean).join('\n\n')
    case 'human':
      return why ? why : 'Need you to weigh in on this one.'
    case 'capped':
      return 'Paused autopilot after 3 rounds. Take a look before I keep going.'
    case 'plan_approved':
      return ['Plan looks solid. Approved it — implementation is underway.', why].filter(Boolean).join('\n\n')
  }
}

// ── chat errors (chat-error.ts) ──

export interface ChatErrorLike {
  headline?: string
  guidance?: string
  reason?: string
  scope?: string
  historical?: boolean
}

const WARNING_REASONS = ['usage_limit', 'quota', 'rate_limit', 'model_access', 'auth', 'capability', 'context', 'update']

/** Error ink, warning ink, or the quiet grey of an earlier attempt. */
export function chatErrorTone(error: ChatErrorLike, active: boolean): 'error' | 'warning' | 'history' {
  if (!active || error.historical) return 'history'
  if (error.scope === 'interrupted_run') return 'warning'
  return error.reason && WARNING_REASONS.includes(error.reason) ? 'warning' : 'error'
}

/** The headline and what to do next; an earlier error reads "Earlier: …". */
export function chatErrorCopy(error: ChatErrorLike, active: boolean): { headline: string; guidance: string } {
  const scope = error.scope === 'ken_error' ? 'Ken: ' : error.scope === 'autopilot_error' ? 'Autopilot: ' : ''
  const original = error.headline ?? 'Something went wrong'
  const headline = scope && original.startsWith(scope) ? original.slice(scope.length) : original
  if (!active || error.historical) return { headline: `${scope}Earlier: ${headline}`, guidance: 'From a previous attempt. Open details for the original report.' }
  const known = error.reason || error.scope === 'interrupted_run'
  const guidance = known ? (error.guidance ?? 'Open details to see what was reported.') : 'Open details to see what was reported.'
  return { headline: `${scope}${known ? headline : 'Something went wrong'}`, guidance }
}

/** Only a new message of yours retires the latest error. */
export function activeChatErrorId(items: readonly { id: number; kind: string; historical?: boolean }[]): number | null {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]!
    if (item.kind === 'user') return null
    if (item.kind === 'error') return item.historical ? null : item.id
  }
  return null
}
