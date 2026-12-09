// One clock for every moving Dot face, as the desktop's studio-ticker: ~11 frames a second,
// running only while a face listens.

type Tick = (seconds: number) => void

const FRAME_MS = 90
const subscribers = new Set<Tick>()
const started = Date.now()
let timer: ReturnType<typeof setInterval> | null = null

/** Calls `tick` with the time in seconds on every frame. Returns the unsubscribe. */
export function subscribeCritterTick(tick: Tick): () => void {
  subscribers.add(tick)
  timer ??= setInterval(() => {
    const seconds = (Date.now() - started) / 1000
    for (const f of subscribers) f(seconds)
  }, FRAME_MS)
  return () => {
    subscribers.delete(tick)
    if (subscribers.size === 0 && timer !== null) {
      clearInterval(timer)
      timer = null
    }
  }
}
