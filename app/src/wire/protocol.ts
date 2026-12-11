// The phone link's wire types. A copy of @kenkaiiii/gg-protocol phone.ts, play.ts and
// proof.ts (the desktop side); change both together.

export type WorkspaceMode = 'code' | 'chat' | 'motion'
export type ChatAgentId = 'general' | 'therapist' | 'research'

export interface SealedBox {
  n: string
  c: string
}

export type PhoneFrame =
  | { k: 'open'; pub: string; eph: string; box: SealedBox }
  | { k: 'accept'; eph: string; box: SealedBox }
  | { k: 'reject'; reason: 'unknown_phone' | 'pairing_expired' | 'bad_proof' | 'bad_box' }
  | { k: 'box'; box: SealedBox }
  | PhoneChunkFrame

export interface PhoneChunkFrame {
  k: 'chunk'
  id: string
  i: number
  n: number
  s: string
}

export type RelayErrorCode = 'bad_frame' | 'unauthorized' | 'too_large' | 'host_replaced' | 'no_host' | 'kicked' | 'rate_limited'

export type RelayToClient =
  | { t: 'ready'; host: boolean }
  | { t: 'host'; up: boolean }
  | { t: 'msg'; d: PhoneFrame }
  | { t: 'error'; code: RelayErrorCode; message: string }
  | { t: 'pong' }

export type ClientToRelay =
  | { t: 'auth'; token: string }
  | { t: 'msg'; d: PhoneFrame }
  | { t: 'ping' }
  /** This phone's APNs token, kept by the relay under its token hash; null stops pushes. */
  | { t: 'push'; apns: string; env: PushEnv }
  | { t: 'push'; apns: null }

export type PushEnv = 'sandbox' | 'production'

/** Which pushes this phone wants (POST /phone/push), applied on the computer. */
export interface PhonePushPrefs {
  enabled: boolean
  done: boolean
  ask: boolean
  sound: boolean
}

/** POST /phone/push: the push key (32 bytes, base64url) and prefs; `key: null` turns pushes off. */
export interface PhonePushRequest {
  key: string | null
  prefs: PhonePushPrefs
}

export type PhoneOpen = { t: 'pair'; proof: string; name: string; platform: string } | { t: 'resume' }

export interface PhoneMachine {
  name: string
  platform: string
}

export interface PhoneWelcome {
  t: 'welcome'
  machine: PhoneMachine
  version: string
  device?: { id: string; token: string }
}

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'

export interface PhoneRequest {
  t: 'req'
  id: number
  method: HttpMethod
  path: string
  session?: string
  body?: unknown
}

export type PhoneToHostBody = PhoneRequest | { t: 'sub'; session: string } | { t: 'unsub'; session: string } | { t: 'ping' }
export type PhoneToHost = { q: number } & PhoneToHostBody

export interface PhoneLiveSession {
  sessionId: string
  sessionPath: string | null
  cwd: string
  mode: WorkspaceMode
  chatAgent: ChatAgentId
  title: string | null
  status: 'run' | 'ask' | 'idle'
  window: boolean
  phone: boolean
  /** A Play thread: its channel, and the project for a coder (null: the captain). */
  play?: { channelId: string; project: string | null }
}

export type HostToPhone = { q: number } & (
  | { t: 'res'; id: number; status: number; body: unknown }
  | { t: 'evt'; session: string; type: string; data: unknown }
  | { t: 'live'; sessions: PhoneLiveSession[] }
  | { t: 'play'; state: PlayState }
  | { t: 'pong' }
  | { t: 'bye'; reason: 'unpaired' }
)

export interface PhoneOpenSessionResponse {
  sessionId: string
  sessionPath: string | null
  cwd: string
}

export interface PhonePairingPayload {
  v: 1
  relay: string
  room: string
  key: string
  secret: string
  name: string
  exp: number
}

// ── Play (gg-protocol play.ts) ──

export type PlayCritterBody = 'wide' | 'round' | 'tall' | 'diamond' | 'gem'
export type PlayCritterEars = 'cat' | 'round' | 'horn' | 'antenna' | 'none'
export type PlayCritterEyes = 'normal' | 'close' | 'big' | 'wide'
export type PlayTint = 'grey' | 'sky' | 'butter' | 'sage' | 'sand' | 'lilac' | 'mint' | 'peri' | 'rose' | 'steel' | 'olive'

export interface PlayCritter {
  body: PlayCritterBody
  ears: PlayCritterEars
  eyes: PlayCritterEyes
  tint: PlayTint
}

export interface PlayLead {
  name: string
  critter: PlayCritter
}

export interface PlayWatch {
  ci: boolean
  pr: boolean
}

/** A kind of risky step a coder stops for: pushes, merges, branch deletes, installs, manifest and .env edits. */
export type PlayRiskyKind = 'push' | 'merge' | 'branch-delete' | 'install' | 'deps' | 'env'

export interface PlayChannel {
  id: string
  name: string
  lead: PlayLead
  folders: string[]
  about: Record<string, string>
  watch: PlayWatch
  projectWatch: Record<string, PlayWatch>
  /** Kinds of risky step this channel's coders take without asking. Absent from a desktop older than Approvals. */
  allowSteps?: PlayRiskyKind[]
  leadSessionPath?: string
  createdAt: string
}

export type PlayCoderStatus = 'queued' | 'working' | 'asking'

export interface PlayCoderState {
  project: string
  /** Its job's session, or null while the job waits to start. */
  sessionPath: string | null
  title: string
  status: PlayCoderStatus
  queued: number
}

/** A captain's memory entry (gg-protocol PlayMemory). */
export type PlayMemoryKind = 'rule' | 'preference' | 'decision' | 'lesson' | 'fact'
export interface PlayMemory {
  id: string
  text: string
  kind: PlayMemoryKind
  createdAt: string
  confirmedAt: string
  expiresAt?: string
}
/** GET /play/channels/:id/memory: the channel's entries and the facts every captain reads. */
export interface PlayMemorySnapshot {
  channel: PlayMemory[]
  shared: PlayMemory[]
  channelMax: number
  sharedMax: number
}

export interface PlayChannelState extends PlayChannel {
  /** The channel's folder: its captain session's cwd. */
  dir: string
  status: 'idle' | 'working' | 'asking'
  /** Projects still being read; the captain starts once this is empty. */
  reading: string[]
  coders: PlayCoderState[]
}

export interface PlayAskOption {
  label: string
  value?: string
  hint?: string
  recommended?: boolean
}

export interface PlayAskQuestion {
  id: string
  question: string
  kind: 'confirm' | 'choice' | 'multi' | 'text'
  detail?: string
  options?: PlayAskOption[]
  allowOther?: boolean
}

export interface PlayRequest {
  sessionId: string
  channelId: string
  /** The coder's project; null: the captain asked. */
  project: string | null
  sessionPath: string | null
  askId: string
  questions: PlayAskQuestion[]
}

export interface PlayState {
  channels: PlayChannelState[]
  requests: PlayRequest[]
}

/** A user bubble's Play label: a job or notice, or a coder's reply. */
export interface PlayBubble {
  kind: 'message' | 'reply'
  from: string
  title?: string
  project?: string
  sessionPath?: string
}

export interface PlayChannelUpdateInput {
  name?: string
  watch?: Partial<PlayWatch>
  projectWatch?: { folder: string; watch: Partial<PlayWatch> }
  /** Allows a kind of risky step for good (true) or makes it ask again (false). */
  allowSteps?: Partial<Record<PlayRiskyKind, boolean>>
}

// ── Proof (gg-protocol proof.ts) ──

/** A screenshot or recording a tool made, by its path on the user's machine. */
export interface VisualMedia {
  kind: 'image' | 'video'
  path: string
  mediaType: string
  /** Still frame for a video. */
  poster?: string
  durationMs?: number
  /** WebVTT captions for a video. */
  captions?: string
  /** Pixel size, so a card can hold its shape before the picture loads. */
  width?: number
  height?: number
  label?: string
}

/** A Proof's life: planned, running, then a verdict. Anything but `pass` counts as not passed. */
export type ProofStage = 'plan' | 'running' | 'pass' | 'fail' | 'partial'

/** What the Proof exercised. */
export type ProofTarget = 'web' | 'phone' | 'desktop' | 'cli'

export interface ProofStep {
  title: string
  status: 'pending' | 'pass' | 'fail' | 'skipped'
  detail?: string
  /** Indexes into the Proof's `evidence`. */
  evidence?: number[]
}

/** A Proof: plan, steps, verdict and evidence, kept in `.gg/proof/<id>/proof.json`. */
export interface Proof {
  id: string
  title: string
  stage: ProofStage
  target: ProofTarget
  createdAt: string
  updatedAt: string
  /** The project it ran in. */
  cwd: string
  sessionPath?: string
  /** What will be checked, written before running. */
  plan: string[]
  steps: ProofStep[]
  /** One or two sentences on the outcome. */
  summary?: string
  evidence: VisualMedia[]
  /** Self-contained HTML report next to proof.json. */
  reportPath?: string
  /** Where the media was published for a pull request (`gg-proof` branch). */
  published?: { branch: string; commit: string; urls: string[] }
}
