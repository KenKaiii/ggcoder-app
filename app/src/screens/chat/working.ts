// The working line's rotating word (gg-app/src/WorkingLine.tsx); change both together.

/** One word for the whole turn, whatever it is doing; it moves on every few seconds. */
export const WORKING_WORDS = [
  'Grinding…',
  'Rubber-ducking…',
  'Speedrunning…',
  'Yak-shaving…',
  'Leveling up…',
  'Spelunking…',
  'Min-maxing…',
  'Bit-twiddling…',
  'Respawning…',
  'Wrangling…',
  'Questing…',
  'Tinkering…',
  'Combo-ing…',
  'Untangling…',
  'Farming XP…',
  'Hacking away…',
  'Button-mashing…',
  'Bug-hunting…',
  'Loading the next level…',
  'Vibe-coding…',
] as const
export const WORD_MS = 7_000

/** The turn's word: fixed by when the turn began and how long it has run, so the phone and desktop agree. */
export function workingWord(startedAt: number | null, now: number): string {
  const n = WORKING_WORDS.length
  if (startedAt === null) return WORKING_WORDS[0]
  const seed = Math.floor(startedAt / 1000) % n
  const step = Math.floor(Math.max(0, now - startedAt) / WORD_MS)
  return WORKING_WORDS[(seed + step) % n]!
}

/** The desktop's activity-format.ts formatElapsed: "12s", "2m", "2m 5s". */
export function elapsed(ms: number): string {
  const s = Math.round(Math.max(0, ms) / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const r = s % 60
  return r > 0 ? `${m}m ${r}s` : `${m}m`
}
