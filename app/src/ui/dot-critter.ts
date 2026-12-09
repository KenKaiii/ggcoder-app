// Play's captains as Dot matrix critters, hand-drawn on one 16 × 16 dot grid with
// eyes cut out of them: the desktop's gg-app/src/dot-critter.ts. It paints a canvas
// each frame; here `dotFrame` returns the same frame's circles and their colours,
// which DotFace hands to a native canvas.
import type { PlayCritter } from '../wire/protocol'

export type CritterMood = 'idle' | 'working' | 'needs' | 'done' | 'failed' | 'asleep'

/** Every critter is hand-drawn on one 16 × 16 dot grid, so each dot is placed, not sampled. */
export const GRID = 16
const CELL = 32 / GRID

interface Body {
  /** Rows of the body, top to bottom: `#` lit, `.` dark. Columns 1 to 14 only, rows 1 to 14. */
  rows: readonly string[]
  /** The top row of the eyes. */
  eye: number
  /** Where the ears stand: the row of their tips and the left ear's outer column. */
  earRow: number
  earCol: number
}

const BODIES: Record<PlayCritter['body'], Body> = {
  // A round blob on two stubby feet.
  round: {
    rows: [
      '................',
      '................',
      '................',
      '................',
      '.....######.....',
      '...##########...',
      '..############..',
      '..############..',
      '.##############.',
      '.##############.',
      '.##############.',
      '.##############.',
      '..############..',
      '...##########...',
      '...###....###...',
      '................',
    ],
    eye: 8,
    earRow: 2,
    earCol: 3,
  },
  // A squat toad, splay-footed.
  wide: {
    rows: [
      '................',
      '................',
      '................',
      '................',
      '................',
      '......####......',
      '....########....',
      '..############..',
      '.##############.',
      '.##############.',
      '.##############.',
      '.##############.',
      '.##############.',
      '..############..',
      '.####......####.',
      '................',
    ],
    eye: 9,
    earRow: 3,
    earCol: 2,
  },
  // A tall bean with little arms.
  tall: {
    rows: [
      '................',
      '................',
      '................',
      '................',
      '.....######.....',
      '....########....',
      '...##########...',
      '...##########...',
      '...##########...',
      '..############..',
      '..############..',
      '...##########...',
      '...##########...',
      '....########....',
      '....##....##....',
      '................',
    ],
    eye: 7,
    earRow: 2,
    earCol: 4,
  },
  // A ghost with a scalloped hem.
  diamond: {
    rows: [
      '................',
      '................',
      '................',
      '................',
      '......####......',
      '....########....',
      '...##########...',
      '..############..',
      '..############..',
      '..############..',
      '..############..',
      '..############..',
      '..############..',
      '..############..',
      '..##.##..##.##..',
      '................',
    ],
    eye: 8,
    earRow: 2,
    earCol: 3,
  },
  // A little squid: a domed head on four legs.
  gem: {
    rows: [
      '................',
      '................',
      '................',
      '................',
      '......####......',
      '....########....',
      '...##########...',
      '..############..',
      '..############..',
      '..############..',
      '..############..',
      '...##########...',
      '...#.##..##.#...',
      '..##.#....#.##..',
      '..#..##..##..#..',
      '................',
    ],
    eye: 8,
    earRow: 2,
    earCol: 3,
  },
}

/** The left ear, its tip on the top row; the right ear mirrors it. `dx` shifts it in from the ear column. */
const EARS: Record<Exclude<PlayCritter['ears'], 'none'>, { rows: readonly string[]; dx: number }> = {
  cat: { rows: ['#..', '##.', '###'], dx: 0 },
  round: { rows: ['.##.', '####', '####'], dx: -1 },
  horn: { rows: ['#.', '##', '.#'], dx: 2 },
  // Only the left one draws: a leaning stalk with a bead on top.
  antenna: { rows: ['.....##', '.....##', '....#..', '....#..'], dx: 0 },
}

function blur(src: Float32Array, n: number, r: number): Float32Array {
  let a = new Float32Array(src)
  const b = new Float32Array(n * n)
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        let s = 0
        for (let k = -r; k <= r; k++) {
          const xx = x + k
          if (xx >= 0 && xx < n) s += a[y * n + xx] ?? 0
        }
        b[y * n + x] = s / (2 * r + 1)
      }
    a = new Float32Array(n * n)
    for (let x = 0; x < n; x++)
      for (let y = 0; y < n; y++) {
        let s = 0
        for (let k = -r; k <= r; k++) {
          const yy = y + k
          if (yy >= 0 && yy < n) s += b[yy * n + x] ?? 0
        }
        a[y * n + x] = s / (2 * r + 1)
      }
  }
  return a
}

const sprites = new Map<string, Uint8Array>()
const shades = new Map<string, Float32Array>()

/** The critter's lit dots, row by row (GRID × GRID). */
export function spriteFor(c: Pick<PlayCritter, 'body' | 'ears'>): Uint8Array {
  const key = `${c.body}/${c.ears}`
  const cached = sprites.get(key)
  if (cached) return cached
  const b = BODIES[c.body]
  const m = new Uint8Array(GRID * GRID)
  const lit = (x: number, y: number): void => {
    if (x >= 0 && y >= 0 && x < GRID && y < GRID) m[y * GRID + x] = 1
  }
  b.rows.forEach((row, y) => {
    for (let x = 0; x < GRID; x++) if (row[x] === '#') lit(x, y)
  })
  if (c.ears !== 'none') {
    const ear = EARS[c.ears]
    const one = c.ears === 'antenna'
    ear.rows.forEach((row, dy) => {
      for (let dx = 0; dx < row.length; dx++) {
        if (row[dx] !== '#') continue
        const x = b.earCol + ear.dx + dx
        lit(x, b.earRow + dy)
        if (!one) lit(GRID - 1 - x, b.earRow + dy)
      }
    })
  }
  sprites.set(key, m)
  return m
}

/** A soft copy of the sprite: dots near its edge draw a little dimmer, so it looks rounded. */
function shadeFor(c: PlayCritter): Float32Array {
  const key = `${c.body}/${c.ears}`
  const cached = shades.get(key)
  if (cached) return cached
  const h = blur(Float32Array.from(spriteFor(c)), GRID, 1)
  shades.set(key, h)
  return h
}

/** The lit span of a sprite row, or null when the row is dark. */
function rowSpan(m: Uint8Array, y: number): [number, number] | null {
  let a = -1
  let b = -1
  for (let x = 0; x < GRID; x++)
    if (m[y * GRID + x]) {
      if (a < 0) a = x
      b = x
    }
  return a < 0 ? null : [a, b]
}

/** Where the eyes sit: the left eye's first column, its width and height, and the gap to the right eye. */
export function eyesFor(c: PlayCritter): { left: number; w: number; h: number; gap: number; row: number } {
  const b = BODIES[c.body]
  const m = spriteFor(c)
  const w = 2
  const h = c.eyes === 'big' ? 3 : 2
  let gap = c.eyes === 'close' ? 2 : c.eyes === 'wide' ? 6 : 4
  // Keep a dot of body outside each eye, so it never opens onto the edge.
  let inner = GRID
  for (let y = b.eye; y < b.eye + h; y++) {
    const s = rowSpan(m, y)
    if (s) inner = Math.min(inner, GRID / 2 - s[0] - 1)
  }
  while (gap > 2 && gap / 2 + w > inner) gap -= 2
  return { left: GRID / 2 - gap / 2 - w, w, h, gap, row: b.eye }
}

type Seg = [number, number][]
function eyeSegs(L: number, R: number, y: number, st: CritterMood): Seg[] {
  const out: Seg[] = []
  for (const cx of [L, R]) {
    if (st === 'done')
      out.push([
        [cx - 1.8, y + 0.8],
        [cx, y - 1.1],
        [cx + 1.8, y + 0.8],
      ])
    else if (st === 'failed')
      out.push(
        [
          [cx - 1.4, y - 1.4],
          [cx + 1.4, y + 1.4],
        ],
        [
          [cx + 1.4, y - 1.4],
          [cx - 1.4, y + 1.4],
        ],
      )
    else if (st === 'asleep')
      out.push([
        [cx - 1.7, y + 0.6],
        [cx + 1.7, y + 0.6],
      ])
  }
  return out
}

function nearSegs(u: number, v: number, segs: Seg[], d: number): boolean {
  for (const s of segs)
    for (let i = 1; i < s.length; i++) {
      const [ax, ay] = s[i - 1]!
      const [bx, by] = s[i]!
      const dx = bx - ax
      const dy = by - ay
      const q = Math.max(0, Math.min(1, ((u - ax) * dx + (v - ay) * dy) / (dx * dx + dy * dy)))
      if (Math.hypot(u - ax - q * dx, v - ay - q * dy) < d) return true
    }
  return false
}

function hsh(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

/**
 * How one critter moves: its own idle habit, speed and place in the cycle, so a row of them never
 * moves in step (DotCritter's CritterMotion, without the desktop's hover reactions).
 */
export interface CritterMotion {
  readonly variant: number
  readonly phase: number
  readonly speed: number
}
export const PLAIN_MOTION: CritterMotion = { variant: 0, phase: 0, speed: 1 }
const IDLE_HABITS = 4

/** A critter's own motion, picked from its seed (an id, else its look). */
export function motionFor(seed: string): CritterMotion {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  const u = (n: number): number => ((Math.imul(h ^ (h >>> 15), n) >>> 0) % 10007) / 10007
  return {
    variant: Math.floor(u(2246822519) * IDLE_HABITS),
    phase: u(3266489917) * 13,
    speed: 0.82 + u(668265263) * 0.36,
  }
}

const ease = (p: number): number => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2)
function seg(p: number, pts: [number, number][]): number {
  for (let i = 1; i < pts.length; i++) {
    const [p1, v1] = pts[i]!
    if (p <= p1) {
      const [p0, v0] = pts[i - 1]!
      return v0 + (v1 - v0) * ease(p1 === p0 ? 1 : (p - p0) / (p1 - p0))
    }
  }
  return pts[pts.length - 1]![1]
}

/** Where the eyes look and how open they are, at `t0` seconds. */
function eyeAnim(st: CritterMood, t0: number, still: boolean, m: CritterMotion): { dx: number; dy: number; open: number } {
  if (still) return { dx: st === 'needs' ? 0.5 : 0, dy: st === 'needs' ? -1.1 : 0, open: 1 }
  const t = t0 * m.speed + m.phase
  if (st === 'idle' && m.variant === 1) {
    // Glances up, then a double blink.
    const p = (t % 5.5) / 5.5
    return {
      dx: seg(p, [[0, 0], [0.2, 0], [0.25, -1.2], [0.5, -1.2], [0.55, 0], [1, 0]]),
      dy: seg(p, [[0, 0], [0.2, 0], [0.25, -1], [0.5, -1], [0.55, 0], [1, 0]]),
      open: seg(p, [[0, 1], [0.74, 1], [0.76, 0.08], [0.78, 1], [0.82, 1], [0.84, 0.08], [0.86, 1], [1, 1]]),
    }
  }
  if (st === 'idle' && m.variant === 2) {
    // Looks down, then hops (bodyLift) and blinks on landing.
    const p = (t % 6) / 6
    return {
      dx: 0,
      dy: seg(p, [[0, 0], [0.3, 0], [0.35, 0.9], [0.6, 0.9], [0.66, -0.6], [0.8, 0], [1, 0]]),
      open: seg(p, [[0, 1], [0.8, 1], [0.82, 0.08], [0.84, 1], [1, 1]]),
    }
  }
  if (st === 'idle' && m.variant === 3) {
    // Slow side to side, a long look each way.
    const p = (t % 8) / 8
    return {
      dx: seg(p, [[0, 0], [0.15, -1.5], [0.45, -1.5], [0.6, 1.5], [0.9, 1.5], [1, 0]]),
      dy: 0,
      open: seg(p, [[0, 1], [0.5, 1], [0.52, 0.08], [0.54, 1], [1, 1]]),
    }
  }
  if (st === 'idle') {
    const p = (t % 7) / 7
    return {
      dx: seg(p, [[0, 0], [0.28, 0], [0.32, 1.5], [0.58, 1.5], [0.62, 0], [1, 0]]),
      dy: 0,
      open: seg(p, [[0, 1], [0.86, 1], [0.88, 0.08], [0.9, 1], [1, 1]]),
    }
  }
  if (st === 'working') {
    const p = (t % 2.4) / 2.4
    return {
      dx: seg(p, [[0, -1.2], [0.22, 1.6], [0.4, 1.6], [0.6, -1.2], [1, -1.2]]),
      dy: 0.3,
      open: seg(p, [[0, 1], [0.82, 1], [0.84, 0.1], [0.88, 1], [1, 1]]),
    }
  }
  if (st === 'needs') {
    const p = (t % 2) / 2
    return { dx: 0.5, dy: seg(p, [[0, -1.1], [0.55, -1.1], [0.7, -1.8], [0.85, -1.1], [1, -1.1]]), open: 1 }
  }
  return { dx: 0, dy: 0, open: 1 }
}

/** How far the body bobs, in viewBox units (negative is up). */
export function bodyLift(st: CritterMood, t0: number, still: boolean, m: CritterMotion = PLAIN_MOTION): number {
  if (still) return 0
  const t = t0 * m.speed + m.phase
  if (st === 'idle' && m.variant === 2) return seg((t % 6) / 6, [[0, 0], [0.66, 0], [0.72, -2.4], [0.78, 0], [1, 0]])
  if (st === 'working') return -0.55 * (1 - Math.cos(((t % 1.2) / 1.2) * 2 * Math.PI))
  if (st === 'needs') return seg((t % 2) / 2, [[0, 0], [0.55, 0], [0.66, -3.2], [0.78, 0], [1, 0]])
  return 0
}

/**
 * How bright one dot is in its mood's shine: a gloss lit from the top left on every critter, plus each
 * mood's own light moving over it (a sweep while working, a passing glint at rest, a ripple when it
 * needs you, twinkles when done, a flicker when failed, a slow tide asleep). Still: the gloss alone.
 */
export function shine(st: CritterMood, gx: number, gy: number, n: number, tm: number, still: boolean): number {
  const d = (gx + gy) / (2 * n)
  const gloss = 1.08 - 0.22 * d
  if (still) return gloss
  switch (st) {
    case 'working':
      return 0.86 + 0.26 * Math.sin((gx + gy) * 0.7 - tm * 9)
    case 'idle': {
      // One narrow band of light crossing every few seconds.
      const off = d - (((tm / 4.2) % 1) * 2.4 - 0.7)
      return gloss * (0.86 + 0.5 * Math.exp(-(off * off) / 0.006))
    }
    case 'needs': {
      const r = Math.hypot(gx / n - 0.5, gy / n - 0.5)
      return gloss * (0.8 + 0.22 * Math.sin(r * 16 - tm * 6))
    }
    case 'done':
      return gloss * (0.86 + 0.4 * Math.max(0, Math.sin(tm * 2.2 + hsh(gx, gy) * 40)) ** 8)
    case 'failed':
      return gloss * (hsh(gx + Math.floor(tm * 5), gy) > 0.85 ? 0.55 : 1)
    case 'asleep':
      return gloss * (0.82 + 0.18 * Math.sin(gy * 0.5 - tm * 1.2))
  }
}

/** One circle of a frame, in viewBox units (0 to 32), and its tone: below 1 deeper, above 1 toward white. */
export interface Dot {
  x: number
  y: number
  r: number
  tone: number
}

/**
 * One frame of the desktop's drawDots at `t` seconds, as circles in the order they paint: the body's
 * dots, a bead's highlight on each when the face is big, and a catchlight in each open eye. Its bob
 * (bodyLift) is snapped to whole cells.
 */
export function dotFrame(c: PlayCritter, size: number, st: CritterMood, t: number, still: boolean, m: CritterMotion = PLAIN_MOTION): Dot[] {
  const S = spriteFor(c)
  const H = shadeFor(c)
  const eyes = eyesFor(c)
  const L = (eyes.left + eyes.w / 2) * CELL
  const R = (eyes.left + eyes.w + eyes.gap + eyes.w / 2) * CELL
  const eyeY = (eyes.row + eyes.h / 2) * CELL
  // Small marks (chat lines) use touching dots, so the shape reads solid.
  const small = size < 32
  // Big ones get a bead's highlight per dot, so they read as lit glass rather than flat discs.
  const bead = size >= 40
  const rad = CELL * (small ? 0.5 : 0.42)
  const e = eyeAnim(st, t, still, m)
  const open = st !== 'done' && st !== 'failed' && st !== 'asleep'
  const segs = eyeSegs(L, R, eyeY, st)
  const sdx = Math.round(e.dx / CELL)
  const sdy = Math.round(e.dy / CELL)
  const lift = Math.round(bodyLift(st, t, still, m) / CELL) * CELL
  const lit = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < GRID && y < GRID && S[y * GRID + x] === 1
  /** 0: not an eye; 1: the eye's dark; 2: its catchlight, top left. */
  const eyeCell = (gx: number, gy: number): 0 | 1 | 2 => {
    const r0 = eyes.row + sdy
    if (gy < r0 || gy >= r0 + eyes.h) return 0
    for (const base of [eyes.left, eyes.left + eyes.w + eyes.gap]) {
      // Glancing aside never cuts the eye into the outline.
      let c0 = base + sdx
      while (c0 > base && !lit(c0 + eyes.w, gy)) c0--
      while (c0 < base && !lit(c0 - 1, gy)) c0++
      if (gx >= c0 && gx < c0 + eyes.w) {
        if (e.open < 0.5) return gy === r0 + Math.floor(eyes.h / 2) ? 1 : 0
        return gx === c0 && gy === r0 ? 2 : 1
      }
    }
    return 0
  }
  const out: Dot[] = []
  for (let gy = 0; gy < GRID; gy++)
    for (let gx = 0; gx < GRID; gx++) {
      if (!lit(gx, gy)) continue
      const u = (gx + 0.5) * CELL
      const v = (gy + 0.5) * CELL + lift
      const eye = open ? eyeCell(gx, gy) : 0
      // A catchlight makes the eye look back at you, not a hole cut through.
      if (eye === 2 && bead) out.push({ x: u, y: v, r: rad * 0.62, tone: 1.7 })
      if (eye) continue
      if (!open && nearSegs(u, v - lift, segs, CELL * 0.62)) continue
      if (st === 'failed' && hsh(gx, gy) > 0.8) continue
      // Rounded: the rim falls off into shade, the top left catches the light.
      const rim = Math.min(1, (H[gy * GRID + gx] ?? 0) * 1.25)
      let I = (small ? 0.9 : 0.66) + (small ? 0.1 : 0.34) * rim
      I *= shine(st, gx, gy, GRID, t * m.speed + m.phase, still)
      if (st === 'asleep') I *= 0.55
      out.push({ x: u, y: v, r: rad, tone: I })
      if (bead) out.push({ x: u - rad * 0.32, y: v - rad * 0.32, r: rad * 0.38, tone: Math.max(I, 0.9) * 1.32 })
    }
  return out
}

/** A tint (#rrggbb) at a tone, as 0xRRGGBB: brightness as colour, not transparency (drawDots tone). */
export function toneColor(hex: string, I: number): number {
  const n = parseInt(hex.slice(1, 7), 16)
  const k = I <= 1 ? I : 1
  const w = I > 1 ? Math.min(0.55, (I - 1) * 1.4) : 0
  const ch = (v: number): number => Math.round(v * k + (255 - v * k) * w)
  return (ch((n >> 16) & 0xff) << 16) | (ch((n >> 8) & 0xff) << 8) | ch(n & 0xff)
}

/**
 * The part of the 32-unit viewBox every face can reach: columns 1 to 14, from the ears' top row (2) less
 * the highest hop (two cells) down to the feet (row 14). Scaled into a box, no face draws outside it,
 * and every face stands on the same line.
 */
export const FACE_VIEW = { x: 1 * CELL, y: 0, w: 14 * CELL, h: 15 * CELL } as const

/**
 * Circles as the native canvas takes them (x, y, radius in points, 0xRRGGBB), with the reachable part
 * of the viewBox (FACE_VIEW: ears, feet and the highest hop) scaled into the box and centred in it.
 */
export function placeDots(dots: readonly Dot[], size: number, tint: string): number[] {
  const k = size / Math.max(FACE_VIEW.w, FACE_VIEW.h)
  const x0 = (size - FACE_VIEW.w * k) / 2 - FACE_VIEW.x * k
  const y0 = (size - FACE_VIEW.h * k) / 2 - FACE_VIEW.y * k
  const out: number[] = []
  for (const d of dots) out.push(x0 + d.x * k, y0 + d.y * k, d.r * k, toneColor(tint, d.tone))
  return out
}

const frames = new Map<string, Dot[]>()

/** A critter's still frame for a box edge and mood (cached). */
export function dotGrid(c: PlayCritter, size: number, st: CritterMood = 'idle'): Dot[] {
  const key = `${c.body}/${c.ears}/${c.eyes}/${size < 32}/${size >= 40}/${st}`
  const cached = frames.get(key)
  if (cached) return cached
  const frame = dotFrame(c, size, st, 0, true)
  if (frames.size > 256) frames.clear()
  frames.set(key, frame)
  return frame
}

/** A captain's or coder's status as its critter's mood (DotCritter moodFor). */
export function moodFor(status: 'queued' | 'working' | 'asking' | 'idle'): CritterMood {
  if (status === 'working') return 'working'
  if (status === 'asking') return 'needs'
  if (status === 'queued') return 'asleep'
  return 'idle'
}
