// Who swirls behind onboarding (Welcome, access, Pair): nine critters on a ring, no two alike, cast afresh for each seed.
import { BODIES, EARS, EYES, TINTS } from '../store/notice-copy'
import type { CritterMood } from '../ui/dot-critter'
import type { PlayCritter } from '../wire/protocol'

export interface CastMember {
  /** Also its motion seed: its idle habit, speed and place in the cycle. */
  id: string
  critter: PlayCritter
  mood: CritterMood
  /** Where on the ring it starts (radians), and how far out it rides (1 is the ring itself). */
  angle: number
  orbit: number
  size: number
  /** Its sway as it goes round: how far it tilts (degrees) and how long one sway takes. */
  tilt: number
  swayMs: number
}

/** One turn of the ring. */
export const ORBIT_MS = 36_000
/** The ring, as fractions of the field: round the words in the middle, its sides just inside the screen's edges. */
export const RING = { cx: 0.5, cy: 0.53, rx: 0.46, ry: 0.34 } as const

/** Where a critter is `ms` into the swirl (its centre, as fractions of the field) and its tilt in degrees. Clockwise: y grows downward. */
export function orbitAt(m: Pick<CastMember, 'angle' | 'orbit' | 'tilt' | 'swayMs'>, ms: number): { x: number; y: number; turn: number } {
  const a = m.angle + (ms / ORBIT_MS) * 2 * Math.PI
  return {
    x: RING.cx + RING.rx * m.orbit * Math.cos(a),
    y: RING.cy + RING.ry * m.orbit * Math.sin(a),
    turn: m.tilt * Math.sin((ms / m.swayMs) * 2 * Math.PI),
  }
}

/** Mostly at rest (four idle habits between them), with a few at work, one pleased, one calling and one asleep. */
const MOODS: readonly CritterMood[] = ['idle', 'idle', 'idle', 'idle', 'working', 'working', 'done', 'needs', 'asleep']

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), a | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function welcomeCast(seed: number): CastMember[] {
  const rand = mulberry32(seed)
  const between = (a: number, b: number): number => a + rand() * (b - a)
  const shuffled = <T,>(list: readonly T[]): T[] => {
    const out = [...list]
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[out[i], out[j]] = [out[j]!, out[i]!]
    }
    return out
  }
  // Each body appears at most twice, and the second wears the next ears along from the first's.
  const firstBodies = shuffled(BODIES)
  const firstEars = shuffled(EARS)
  const earsOf = new Map(firstBodies.map((body, i) => [body, firstEars[i % firstEars.length]!]))
  const looks = [
    ...firstBodies.map((body) => ({ body, ears: earsOf.get(body)! })),
    ...shuffled(BODIES).map((body) => ({ body, ears: EARS[(EARS.indexOf(earsOf.get(body)!) + 1) % EARS.length]! })),
  ]
  const eyes = [...shuffled(EYES), ...shuffled(EYES), ...shuffled(EYES)]
  const tints = shuffled(TINTS)
  const moods = shuffled(MOODS)
  // Evenly round the ring, each a little off its mark. The bigger ones ride further out, part off the screen at its sides.
  const first = between(0, 2 * Math.PI)
  return moods.map((mood, i) => {
    const size = Math.round(between(60, 92))
    return {
      id: `welcome-${seed}-${i}`,
      critter: { ...looks[i]!, eyes: eyes[i]!, tint: tints[i]! },
      mood,
      angle: first + ((i + between(-0.12, 0.12)) / moods.length) * 2 * Math.PI,
      orbit: 0.86 + (0.14 * (size - 60)) / 32,
      size,
      tilt: between(4, 10),
      swayMs: Math.round(between(2600, 4800)),
    }
  })
}
