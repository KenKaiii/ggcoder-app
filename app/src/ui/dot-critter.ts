// Play's captains as Dot matrix critters: a body shape quantised onto an LED
// grid, with eyes cut out of it. The desktop's drawDots (gg-app/src/dot-critter.ts)
// paints a canvas; the phone has none, so `dotGrid` returns the same dots (a
// still frame) and DotFace draws each one as a round view.
import type { PlayCritter } from '../wire/protocol'

export type CritterMood = 'idle' | 'working' | 'needs' | 'done' | 'failed' | 'asleep'

interface Body {
  d: string
  top: number
  eye: number
  l: number
  r: number
}

const BODIES: Record<PlayCritter['body'], Body> = {
  wide: {
    d: 'M16 9.5C23.6 9.5 28.5 13.6 28.5 19.6 28.5 25.4 23.4 28.8 16 28.8S3.5 25.4 3.5 19.6C3.5 13.6 8.4 9.5 16 9.5Z',
    top: 9.5,
    eye: 19,
    l: 3.5,
    r: 28.5,
  },
  round: {
    d: 'M16 7.5C22.9 7.5 27 12.4 27 18.8 27 25 22.6 29 16 29S5 25 5 18.8C5 12.4 9.1 7.5 16 7.5Z',
    top: 7.5,
    eye: 18.5,
    l: 5,
    r: 27,
  },
  tall: {
    d: 'M16 6C21.6 6 25 10.4 25 16.6v5.2c0 4.4-3.8 7.4-9 7.4s-9-3-9-7.4v-5.2C7 10.4 10.4 6 16 6Z',
    top: 6,
    eye: 16.8,
    l: 7,
    r: 25,
  },
  diamond: {
    d: 'M16 3.6c1.3 0 2.4.6 3.3 1.5l7.6 7.8c1.7 1.8 1.7 4.6 0 6.4l-7.6 7.8c-1.8 1.9-4.8 1.9-6.6 0l-7.6-7.8c-1.7-1.8-1.7-4.6 0-6.4l7.6-7.8c.9-.9 2-1.5 3.3-1.5Z',
    top: 3.6,
    eye: 16,
    l: 4,
    r: 28,
  },
  gem: {
    d: 'M13.6 5.1c1.4-1 3.4-1 4.8 0l8.4 6c1.4 1 2 2.8 1.5 4.4l-3.1 9.8c-.6 1.7-2.1 2.8-3.9 2.8H10.7c-1.8 0-3.3-1.1-3.9-2.8l-3.1-9.8c-.5-1.6.1-3.4 1.5-4.4Z',
    top: 4.4,
    eye: 17.4,
    l: 3.6,
    r: 28.4,
  },
}

function earParts(kind: PlayCritter['ears'], b: Body): { d: string; w: number }[] {
  const { top: t, l, r } = b
  const circ = (cx: number, cy: number, rr: number): string => `M${cx - rr} ${cy}a${rr} ${rr} 0 1 0 ${2 * rr} 0a${rr} ${rr} 0 1 0 ${-2 * rr} 0Z`
  switch (kind) {
    case 'cat':
      return [
        {
          d: `M${l + 2.2} ${t + 6.2} ${l - 0.4} ${t - 1.2} ${l + 7.4} ${t + 1.4}Z M${r - 2.2} ${t + 6.2} ${r + 0.4} ${t - 1.2} ${r - 7.4} ${t + 1.4}Z`,
          w: 2.4,
        },
      ]
    case 'round':
      return [{ d: circ(l + 4.2, t + 1.6, 3.6) + circ(r - 4.2, t + 1.6, 3.6), w: 0 }]
    case 'horn':
      return [{ d: `M13.4 ${t + 1.5} 16 ${t - 4.2} 18.6 ${t + 1.5}Z`, w: 2 }]
    case 'antenna':
      return [{ d: `M15.1 ${t - 3.4}h1.8v4.5h-1.8Z` + circ(16, t - 3.4, 2.2), w: 0 }]
    default:
      return []
  }
}

// ── SVG paths, flattened to polygons ──

type Pt = [number, number]
interface Sub {
  pts: Pt[]
  closed: boolean
}

const CURVE_STEPS = 12
const ARC_STEPS = 24

/** An SVG path's subpaths as point lists (the commands these shapes use: M L H V C S A Z, either case). */
export function flattenPath(d: string): Sub[] {
  const tokens = d.match(/[MmLlHhVvCcSsAaZz]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? []
  const subs: Sub[] = []
  let cur: Sub | null = null
  let x = 0
  let y = 0
  let sx = 0
  let sy = 0
  let lastCtrl: Pt | null = null
  let cmd = ''
  let i = 0
  const num = (): number => Number(tokens[i++])
  const isNum = (): boolean => i < tokens.length && !/^[A-Za-z]$/.test(tokens[i]!)
  const lineTo = (nx: number, ny: number) => {
    cur?.pts.push([nx, ny])
    x = nx
    y = ny
  }
  const cubic = (x1: number, y1: number, x2: number, y2: number, nx: number, ny: number) => {
    for (let k = 1; k <= CURVE_STEPS; k++) {
      const t = k / CURVE_STEPS
      const u = 1 - t
      cur?.pts.push([u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * nx, u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * ny])
    }
    lastCtrl = [x2, y2]
    x = nx
    y = ny
  }
  const arc = (rx: number, ry: number, rot: number, large: number, sweep: number, nx: number, ny: number) => {
    const phi = (rot * Math.PI) / 180
    const cos = Math.cos(phi)
    const sin = Math.sin(phi)
    const dx = (x - nx) / 2
    const dy = (y - ny) / 2
    const x1 = cos * dx + sin * dy
    const y1 = -sin * dx + cos * dy
    let a = Math.abs(rx)
    let b = Math.abs(ry)
    const lambda = (x1 * x1) / (a * a) + (y1 * y1) / (b * b)
    if (lambda > 1) {
      a *= Math.sqrt(lambda)
      b *= Math.sqrt(lambda)
    }
    const num2 = a * a * b * b - a * a * y1 * y1 - b * b * x1 * x1
    const den = a * a * y1 * y1 + b * b * x1 * x1
    const co = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num2 / den))
    const cx1 = (co * a * y1) / b
    const cy1 = (-co * b * x1) / a
    const cx = cos * cx1 - sin * cy1 + (x + nx) / 2
    const cy = sin * cx1 + cos * cy1 + (y + ny) / 2
    const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
    const t1 = ang(1, 0, (x1 - cx1) / a, (y1 - cy1) / b)
    let dt = ang((x1 - cx1) / a, (y1 - cy1) / b, (-x1 - cx1) / a, (-y1 - cy1) / b)
    if (!sweep && dt > 0) dt -= 2 * Math.PI
    if (sweep && dt < 0) dt += 2 * Math.PI
    for (let k = 1; k <= ARC_STEPS; k++) {
      const t = t1 + (dt * k) / ARC_STEPS
      cur?.pts.push([cx + a * Math.cos(t) * cos - b * Math.sin(t) * sin, cy + a * Math.cos(t) * sin + b * Math.sin(t) * cos])
    }
    x = nx
    y = ny
  }
  while (i < tokens.length) {
    if (!isNum()) cmd = tokens[i++]!
    const rel = cmd === cmd.toLowerCase()
    const ox = rel ? x : 0
    const oy = rel ? y : 0
    switch (cmd.toUpperCase()) {
      case 'M': {
        const nx = num() + ox
        const ny = num() + oy
        cur = { pts: [[nx, ny]], closed: false }
        subs.push(cur)
        x = sx = nx
        y = sy = ny
        // Further pairs after a move are lines.
        cmd = rel ? 'l' : 'L'
        lastCtrl = null
        break
      }
      case 'L':
        lineTo(num() + ox, num() + oy)
        lastCtrl = null
        break
      case 'H':
        lineTo(num() + ox, y)
        lastCtrl = null
        break
      case 'V':
        lineTo(x, num() + oy)
        lastCtrl = null
        break
      case 'C': {
        const v = [num(), num(), num(), num(), num(), num()]
        cubic(v[0]! + ox, v[1]! + oy, v[2]! + ox, v[3]! + oy, v[4]! + ox, v[5]! + oy)
        break
      }
      case 'S': {
        const v = [num(), num(), num(), num()]
        const prev: Pt | null = lastCtrl
        const x1 = prev ? 2 * x - prev[0] : x
        const y1 = prev ? 2 * y - prev[1] : y
        cubic(x1, y1, v[0]! + ox, v[1]! + oy, v[2]! + ox, v[3]! + oy)
        break
      }
      case 'A': {
        const v = [num(), num(), num(), num(), num(), num(), num()]
        arc(v[0]!, v[1]!, v[2]!, v[3]!, v[4]!, v[5]! + ox, v[6]! + oy)
        lastCtrl = null
        break
      }
      case 'Z':
        if (cur) cur.closed = true
        x = sx
        y = sy
        lastCtrl = null
        break
      default:
        i++
    }
  }
  return subs
}

/** Canvas's default nonzero fill rule over every subpath. */
function inside(subs: readonly Sub[], px: number, py: number): boolean {
  let wind = 0
  for (const s of subs) {
    const p = s.pts
    for (let k = 0; k < p.length; k++) {
      const [ax, ay] = p[k]!
      const [bx, by] = p[(k + 1) % p.length]!
      if (ay <= py) {
        if (by > py && (bx - ax) * (py - ay) - (px - ax) * (by - ay) > 0) wind++
      } else if (by <= py && (bx - ax) * (py - ay) - (px - ax) * (by - ay) < 0) wind--
    }
  }
  return wind !== 0
}

function nearEdge(subs: readonly Sub[], px: number, py: number, half: number): boolean {
  for (const s of subs) {
    const p = s.pts
    const n = s.closed ? p.length : p.length - 1
    for (let k = 0; k < n; k++) {
      const [ax, ay] = p[k]!
      const [bx, by] = p[(k + 1) % p.length]!
      const dx = bx - ax
      const dy = by - ay
      const len = dx * dx + dy * dy
      const q = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len))
      if (Math.hypot(px - ax - q * dx, py - ay - q * dy) <= half) return true
    }
  }
  return false
}

// ── The mask, as the desktop renders it (4× the 32-unit viewBox) ──

const MASK_N = 128
interface Mask {
  m: Float32Array
  h: Float32Array
}
const masks = new Map<string, Mask>()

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

function maskFor(c: PlayCritter): Mask {
  const key = `${c.body}/${c.ears}`
  const cached = masks.get(key)
  if (cached) return cached
  const b = BODIES[c.body]
  const parts = [...earParts(c.ears, b).map((e) => ({ subs: flattenPath(e.d), w: e.w })), { subs: flattenPath(b.d), w: 0 }]
  const m = new Float32Array(MASK_N * MASK_N)
  for (let y = 0; y < MASK_N; y++)
    for (let x = 0; x < MASK_N; x++) {
      const u = (x + 0.5) / 4
      const v = (y + 0.5) / 4
      if (parts.some((p) => inside(p.subs, u, v) || (p.w > 0 && nearEdge(p.subs, u, v, p.w / 2)))) m[y * MASK_N + x] = 1
    }
  const mask = { m, h: blur(m, MASK_N, 6) }
  masks.set(key, mask)
  return mask
}

function samp(arr: Float32Array, u: number, v: number): number {
  const x = Math.floor(u * 4)
  const y = Math.floor(v * 4)
  return x < 0 || y < 0 || x >= MASK_N || y >= MASK_N ? 0 : (arr[y * MASK_N + x] ?? 0)
}

type Seg = Pt[]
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
  return nearEdge(
    segs.map((pts) => ({ pts, closed: false })),
    u,
    v,
    d - 1e-9,
  )
}

function hsh(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

/** Grid columns for a box edge: coarser when small, so the shape stays legible. */
export function dotsN(size: number): number {
  return size >= 140 ? 22 : size >= 60 ? 17 : size >= 30 ? 14 : 12
}

/** One lit dot, in viewBox units (0 to 32); `a` is its brightness. */
export interface Dot {
  x: number
  y: number
  a: number
}

export interface DotGrid {
  dots: Dot[]
  /** Each dot's radius, in viewBox units. */
  r: number
  /** Big faces get a soft glow under each dot (1.9× its radius, 0.18× its brightness). */
  glow: boolean
}

const grids = new Map<string, DotGrid>()

/** A critter's dots for a box edge and mood, as one still frame of the desktop's drawDots. */
export function dotGrid(c: PlayCritter, size: number, st: CritterMood = 'idle'): DotGrid {
  const key = `${c.body}/${c.ears}/${c.eyes}/${dotsN(size)}/${size < 24}/${size >= 40}/${st}`
  const cached = grids.get(key)
  if (cached) return cached
  const b = BODIES[c.body]
  const gap = c.eyes === 'close' ? 2.6 : c.eyes === 'wide' ? 4 : 3.2
  const L = 15.6 - gap
  const R = 15.6 + gap
  const rx = c.eyes === 'big' ? 2.1 : 1.75
  const ry = c.eyes === 'big' ? 3.2 : 2.7
  const M = maskFor(c)
  const N = dotsN(size)
  const cell = 32 / N
  // Small marks use touching dots, so the shape reads solid.
  const small = size < 24
  // Still: eyes centred, and lifted a little when it needs you.
  const sdx = Math.round((st === 'needs' ? 0.5 : 0) / cell)
  const sdy = Math.round((st === 'needs' ? -1.1 : 0) / cell)
  const open = st !== 'done' && st !== 'failed' && st !== 'asleep'
  const segs = eyeSegs(L, R, b.eye, st)
  const ecols = rx * 2 > cell * 1.5 ? 2 : 1
  const erows = Math.max(2, Math.round((ry * 2) / cell))
  const eyeCell = (gx: number, gy: number): boolean => {
    for (const cx of [L, R]) {
      const c0 = Math.round(cx / cell - ecols / 2) + sdx
      const r0 = Math.round(b.eye / cell - erows / 2) + sdy
      if (gx >= c0 && gx < c0 + ecols && gy >= r0 && gy < r0 + erows) return true
    }
    return false
  }
  const dots: Dot[] = []
  for (let gy = -1; gy < N + 1; gy++)
    for (let gx = 0; gx < N; gx++) {
      const u = (gx + 0.5) * cell
      const v = (gy + 0.5) * cell
      let lit = samp(M.m, u, v) > 0.5
      if (lit && open && eyeCell(gx, gy)) lit = false
      if (lit && !open && nearSegs(u, v, segs, cell * 0.62)) lit = false
      if (lit && st === 'failed' && hsh(gx, gy) > 0.8) lit = false
      if (!lit) continue
      let I = (small ? 0.88 : 0.72) + (small ? 0.12 : 0.28) * Math.min(1, samp(M.h, u, v) * 1.6)
      // The still frame's shine: a gloss lit from the top left.
      I = Math.min(1, I * (1.08 - (0.22 * (gx + gy)) / (2 * N)))
      if (st === 'asleep') I *= 0.5
      dots.push({ x: u, y: v, a: I })
    }
  const grid = { dots, r: cell * (small ? 0.5 : 0.38), glow: size >= 40 }
  if (grids.size > 256) grids.clear()
  grids.set(key, grid)
  return grid
}

/** A captain's or coder's status as its critter's mood (DotCritter moodFor). */
export function moodFor(status: 'queued' | 'working' | 'asking' | 'idle'): CritterMood {
  if (status === 'working') return 'working'
  if (status === 'asking') return 'needs'
  if (status === 'queued') return 'asleep'
  return 'idle'
}
