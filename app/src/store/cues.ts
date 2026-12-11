// When the open app plays a sound: the same moments the computer pushes for
// (ggcoder phone-bridge/push.ts), seen in the live list and Play's requests.
import type { PhoneLiveSession, PlayState } from '../wire/protocol'

export type Cue = 'done' | 'ask'

/** A finished run shorter than this stays quiet; 0: every finished run sounds. */
export const CUE_MIN_RUN_MS = 0
/** One "needs you" per session in this window (its live ask and its Play request). */
const ASK_QUIET_MS = 30_000

export function createCues(opts: { now: () => number; minRunMs?: number }) {
  const minRunMs = opts.minRunMs ?? CUE_MIN_RUN_MS
  const seen = new Map<string, { status: PhoneLiveSession['status']; runSince: number }>()
  const asked = new Map<string, number>()
  let requests: Set<string> | null = null

  const askOnce = (sessionId: string): boolean => {
    const now = opts.now()
    const last = asked.get(sessionId)
    asked.set(sessionId, now)
    return last === undefined || now - last > ASK_QUIET_MS
  }

  return {
    /** The sound for this live list, if any: a question beats a finish. */
    live(sessions: PhoneLiveSession[]): Cue | null {
      const now = opts.now()
      let cue: Cue | null = null
      const ids = new Set<string>()
      for (const s of sessions) {
        ids.add(s.sessionId)
        const prev = seen.get(s.sessionId)
        const runSince = s.status === 'run' ? (prev?.status === 'run' ? prev.runSince : now) : (prev?.runSince ?? 0)
        seen.set(s.sessionId, { status: s.status, runSince })
        // First sight is the baseline (a reconnect resends the whole list).
        if (!prev || prev.status === s.status) continue
        if (s.status === 'ask' && askOnce(s.sessionId)) cue = 'ask'
        else if (s.status === 'idle' && prev.status === 'run' && now - prev.runSince >= minRunMs && cue === null) cue = 'done'
      }
      for (const id of [...seen.keys()]) if (!ids.has(id)) seen.delete(id)
      return cue
    },
    /** A Play request that wasn't open before. */
    play(state: PlayState): Cue | null {
      const before = requests
      requests = new Set(state.requests.map((r) => r.askId))
      if (!before) return null
      return state.requests.some((r) => !before.has(r.askId) && askOnce(r.sessionId)) ? 'ask' : null
    },
    reset(): void {
      seen.clear()
      asked.clear()
      requests = null
    },
  }
}
