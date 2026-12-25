// The phone's model of a session, mirroring the desktop's transcript items
// (gg-app/src/transcript-item.ts) for what a phone shows.
import type { PlayBubble, Proof, VisualMedia } from '../wire/protocol'

export interface AskOption {
  label: string
  value?: string
  hint?: string
  recommended?: boolean
}

export interface AskQuestion {
  id: string
  question: string
  kind: 'confirm' | 'choice' | 'multi' | 'text'
  detail?: string
  options?: AskOption[]
  allowOther?: boolean
}

export interface AskUserPrompt {
  id: string
  questions: AskQuestion[]
}

export type AskAnswers = Record<string, string | string[]>

export interface PrRef {
  owner: string
  repo: string
  number: number
  url: string
}

export interface ChatError {
  headline?: string
  message?: string
  guidance?: string
  reason?: string
  scope?: string
  text?: string
  /** Restored from history: an earlier attempt, never the current one. */
  historical?: boolean
}

export interface SubAgentLine {
  toolCallId: string
  agentName?: string
  status: 'running' | 'done' | 'error'
  activities: string[]
  toolUseCount: number
  durationMs?: number
}

export interface LiveTool {
  toolCallId: string
  name: string
  args: Record<string, unknown>
  status: 'running' | 'done'
  isError?: boolean
  result?: string
}

/** One tool call in a chat tool block. */
export interface ToolRow {
  toolCallId: string
  name: string
  args: Record<string, unknown>
  status: 'running' | 'done'
  isError?: boolean
  result?: string
  /** Epoch ms the call started (live) or was recorded (history). */
  at?: number
}

/** A run of tool calls between two stretches of reply text. */
export interface ToolsItem {
  kind: 'tools'
  id: number
  tools: ToolRow[]
  startedAt?: number
  endedAt?: number
  /** The turn's last block: its header reads "Worked for …". */
  turnMs?: number
}

export type HookKind = 'ideal' | 'verification' | 'loop_break' | 'regrounding'

export type Item =
  | {
      kind: 'user'
      id: number
      text: string
      at?: number
      images?: string[]
      attachments?: { kind: 'file' | 'video'; name: string }[]
      command?: boolean
      queued?: boolean
      reply?: { question: string; answer: string }[]
      ken?: boolean
      kenSent?: boolean
      /** A Play message delivered to this thread (a job or notice), or a coder's reply. */
      play?: PlayBubble
    }
  | { kind: 'assistant'; id: number; text: string; at?: number; live?: boolean }
  | { kind: 'ken'; id: number; text: string; live?: boolean }
  | { kind: 'info'; id: number; text: string }
  | ToolsItem
  | ({ kind: 'error'; id: number } & ChatError)
  | { kind: 'security'; id: number; rule: string; target: string; count?: number }
  | { kind: 'hook'; id: number; hook: HookKind; verificationReason?: 'recheck' | 'check_review' }
  | { kind: 'images'; id: number; images: { src: string; path?: string }[] }
  /** Recordings a browser or device call saved (annotated reels), by file path. */
  | { kind: 'videos'; id: number; videos: VisualMedia[] }
  /** A Proof: plan, steps, verdict and evidence; one card per Proof, updated in place. */
  | { kind: 'proof'; id: number; proof: Proof }
  | { kind: 'generating_image'; id: number; prompt: string; toolCallId: string; startedAt: number }
  | { kind: 'plan'; id: number; reason: string }
  | { kind: 'plan_decision'; id: number; decision: 'accepted' | 'revise' | 'rejected' }
  | {
      kind: 'ask'
      id: number
      prompt: AskUserPrompt
      answers?: AskAnswers
      sent?: boolean
      cancelled?: boolean
      deferred?: boolean
      answeredBy?: 'ken'
      kenLeft?: string
    }
  | {
      kind: 'shell'
      id: number
      runId: string
      command: string
      status: 'running' | 'done' | 'failed'
      output: string
      exitCode?: number | null
      durationMs?: number
      /** When the phone saw it start: the card's running clock. */
      startedAt?: number
      cancelled?: boolean
      error?: string
    }
  | { kind: 'pr_card'; id: number; pr: PrRef; after?: 'ship' | 'changes' }
  | { kind: 'task'; id: number; title: string }
  | { kind: 'subagent_group'; id: number; agents: SubAgentLine[]; aborted?: boolean }
  | { kind: 'compaction'; id: number; status: 'running' | 'done'; originalCount?: number; newCount?: number }
  | { kind: 'autopilot'; id: number; phase: 'prompted' | 'done' | 'human' | 'capped' | 'plan_approved'; reason?: string; body?: string }

export type ItemKind = Item['kind']

/** The daemon's session state (`ready` / GET /state); only the fields the phone reads are typed. */
export interface AgentState {
  provider?: string
  model?: string
  cwd?: string
  sessionPath?: string | null
  sessionTitle?: string
  mode?: 'code' | 'chat' | 'motion'
  chatAgent?: string
  thinkingLevel?: string | null
  supportedThinkingLevels?: string[]
  contextWindow?: number
  gitBranch?: string | null
  isGitRepo?: boolean
  gitDirtyFileCount?: number
  gitHubCI?: unknown
  planMode?: boolean
  autopilot?: boolean
  goal?: { id: string; name: string; phase: string; paused: boolean; needsKickoff?: boolean; needsResume?: boolean } | null
  [key: string]: unknown
}

export interface QueuedMessage {
  id: string
  text: string
  /** Already handed to the agent: too late to cancel. */
  delivering?: boolean
}

export interface SessionView {
  sessionId: string
  state: AgentState | null
  items: Item[]
  running: boolean
  runState: 'idle' | 'running' | 'cancelling'
  /** One line under the transcript: thinking…, cancelling…, Response ready in 12s. */
  status: string
  thinkingSince: number | null
  /** What the working line says besides working: a retry, or a reply cut off. */
  workState: 'working' | 'retrying' | 'interrupted'
  /** Sent while idle, until the run starts (or gives up): the working line says "Sending…". */
  sendingAt: number | null
  liveTools: LiveTool[]
  tokens: number
  contextTokens: number
  runStartedAt: number | null
  queued: { count: number; messages: QueuedMessage[] }
  planReview: { planPath: string | null; content: string } | null
  planProgress: { total: number; completed: number[] }
  mcpElicit: { id: string; message?: string; [key: string]: unknown } | null
  kenRunning: boolean
  /** When Ken's own turn began: his working line's clock. */
  kenStartedAt: number | null
  autopilotReviewing: boolean
  /** Background tasks (dev servers) from `tasks`. */
  tasks: unknown[]
  /** Run bookkeeping. */
  run: {
    nextId: number
    streamingId: number | null
    kenStreamingId: number | null
    turnEnded: boolean
    armed: HookKind[]
    held: string
    subagentGroupId: number | null
    compactionId: number | null
    errored: boolean
    ackedQueue: Record<string, number>
    shellRows: Record<string, number>
    /** An Accept's decision row, kept to lead the fresh transcript its reset starts. */
    pendingDecision: 'accepted' | null
    /** Items after this id belong to the run going on (its tool blocks close at run_end). */
    fromId: number
    /** Where the shown reply ends in the computer's count (each chunk's `offset` + length). */
    replyEnd: number
    /** The reply so far as the last `ready` had it: fills text this phone missed joining mid-reply. */
    sofar: string
  }
}

export function emptySession(sessionId: string): SessionView {
  return {
    sessionId,
    state: null,
    items: [],
    running: false,
    runState: 'idle',
    status: 'ready',
    thinkingSince: null,
    workState: 'working',
    sendingAt: null,
    liveTools: [],
    tokens: 0,
    contextTokens: 0,
    runStartedAt: null,
    queued: { count: 0, messages: [] },
    planReview: null,
    planProgress: { total: 0, completed: [] },
    mcpElicit: null,
    kenRunning: false,
    kenStartedAt: null,
    autopilotReviewing: false,
    tasks: [],
    run: {
      nextId: 1,
      streamingId: null,
      kenStreamingId: null,
      turnEnded: false,
      armed: [],
      held: '',
      subagentGroupId: null,
      compactionId: null,
      errored: false,
      ackedQueue: {},
      shellRows: {},
      pendingDecision: null,
      fromId: 0,
      replyEnd: 0,
      sofar: '',
    },
  }
}
