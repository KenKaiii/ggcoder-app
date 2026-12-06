// The phone link's wire types. A copy of @kenkaiiii/gg-protocol phone.ts (the
// desktop side); change both together.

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

export type RelayErrorCode = 'bad_frame' | 'unauthorized' | 'too_large' | 'host_replaced' | 'no_host' | 'kicked'

export type RelayToClient =
  | { t: 'ready'; host: boolean }
  | { t: 'host'; up: boolean }
  | { t: 'msg'; d: PhoneFrame }
  | { t: 'error'; code: RelayErrorCode; message: string }
  | { t: 'pong' }

export type ClientToRelay = { t: 'auth'; token: string } | { t: 'msg'; d: PhoneFrame } | { t: 'ping' }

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

export interface PhoneRequest {
  t: 'req'
  id: number
  method: 'GET' | 'POST' | 'DELETE'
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
}

export type HostToPhone = { q: number } & (
  | { t: 'res'; id: number; status: number; body: unknown }
  | { t: 'evt'; session: string; type: string; data: unknown }
  | { t: 'live'; sessions: PhoneLiveSession[] }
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
