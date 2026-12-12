// The Studio palette from the desktop (gg-app/src/App.css, Studio palette),
// for both appearances. See DESIGN.md › Tokens.

export type ThemeName = 'dark' | 'light'

export interface Palette {
  /** The screen. */
  glass: string
  /** Grouped things, one step lighter. */
  panel: string
  /** The composer and inputs. */
  field: string
  /** Sheets and menus. */
  raised: string
  /** Pressed rows and the user's bubble. */
  wash: string
  /** Selected rows. */
  washStrong: string
  /** The faintest fill: an output box, a quiet chip. */
  washSoft: string
  /** A recessed well: a numbered list's badge. */
  well: string
  hairline: string
  /** A visible edge for outlines: the prompt box, chips and rows. */
  border: string
  codeBg: string
  text: string
  textSecondary: string
  /** Quiet ink: details, hints, chevrons. One grey, so nothing reads as a half-step apart. */
  textMuted: string
  /** The brightest ink: work going on now, and the primary fill. */
  bright: string
  onBright: string
  // GG desktop logo colours, separate from the coral used for incoming text.
  splashInk: string
  splashHot: string
  heat: string
  onHeat: string
  error: string
  /** Cautions: a guard that blocked, a soft failure. */
  warning: string
  success: string
  /** Fills that must be solid (contrast checks composite the washes over glass). */
  backdrop: string
}

export const palettes: Readonly<Record<ThemeName, Palette>> = {
  dark: {
    glass: '#16171c',
    panel: '#27282b',
    field: '#1f2023',
    raised: '#2a2b2f',
    wash: 'rgba(223, 229, 235, 0.08)',
    washStrong: 'rgba(223, 229, 235, 0.1)',
    washSoft: 'rgba(223, 229, 235, 0.06)',
    well: 'rgba(0, 0, 0, 0.2)',
    hairline: 'rgba(223, 229, 235, 0.08)',
    border: 'rgba(223, 229, 235, 0.2)',
    codeBg: 'rgba(0, 0, 0, 0.22)',
    text: '#dfe5eb',
    textSecondary: '#bcc3cc',
    textMuted: '#9da5af',
    bright: '#fbfcfd',
    onBright: '#14161a',
    splashInk: '#58a6fa',
    splashHot: '#b5d8ff',
    heat: '#ff7a59',
    onHeat: '#14161a',
    error: '#ff7d70',
    warning: '#f0c75e',
    success: '#7fdc95',
    backdrop: '#16171c',
  },
  light: {
    glass: '#e9ecef',
    panel: '#f3f5f6',
    field: '#eceef1',
    raised: '#f8f9fa',
    wash: 'rgba(10, 20, 40, 0.06)',
    washStrong: 'rgba(10, 20, 40, 0.09)',
    washSoft: 'rgba(10, 20, 40, 0.05)',
    well: 'rgba(10, 20, 40, 0.05)',
    hairline: 'rgba(10, 20, 40, 0.1)',
    border: 'rgba(10, 20, 40, 0.2)',
    codeBg: 'rgba(10, 20, 40, 0.05)',
    text: '#14171b',
    textSecondary: '#333a42',
    textMuted: '#4f5761',
    bright: '#07090b',
    onBright: '#f6f7f9',
    splashInk: '#3a7fcf',
    splashHot: '#1f5fa8',
    heat: '#b23a1c',
    onHeat: '#ffffff',
    error: '#b8241a',
    warning: '#855400',
    success: '#1a6c33',
    backdrop: '#e9ecef',
  },
}

export type PlayTintName = 'grey' | 'sky' | 'butter' | 'sage' | 'sand' | 'lilac' | 'mint' | 'peri' | 'rose' | 'steel' | 'olive'

/**
 * Play's captain tints (gg-app/src/Play.css --play-*): the second hue. Each teammate
 * keeps one: its face's dots, its name, and your bubbles in its thread (ink: playOnTint).
 * Light: deeper, so the dots hold 3:1 on a light panel and white ink reads on them.
 */
export const playTints: Readonly<Record<ThemeName, Record<PlayTintName, string>>> = {
  dark: {
    grey: '#eceff2',
    sky: '#5aa9ff',
    butter: '#ffc940',
    sage: '#4fd47e',
    sand: '#ff9f43',
    lilac: '#a985ff',
    mint: '#2ee0c6',
    peri: '#7f8fff',
    rose: '#ff70b0',
    steel: '#8fb6dc',
    olive: '#b9dc4a',
  },
  light: {
    grey: '#5a6068',
    sky: '#1d62b5',
    butter: '#7a5b00',
    sage: '#1b7a3d',
    sand: '#a6470a',
    lilac: '#6034cc',
    mint: '#0a7366',
    peri: '#3a47cc',
    rose: '#b3245f',
    steel: '#355a80',
    olive: '#4b6800',
  },
}

/** Text on a Play tint (your bubbles). */
export const playOnTint: Readonly<Record<ThemeName, string>> = { dark: '#15161a', light: '#ffffff' }

/** A failed face's dots (dot-critter.ts FAILED_RGB). */
export const playFailed = '#6d737b'

export const type = {
  caption: 11,
  meta: 12,
  body: 14,
  read: 15,
  title: 16,
  large: 20,
  /** The app's name on the Welcome screen: big, at medium weight. */
  display: 38,
  /** Code blocks and tool output (Studio.css --code-size). */
  code: 13,
  /** Line heights as multiples of the size. */
  readLeading: 1.45,
  controlLeading: 1.3,
} as const

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, gutter: 16, row: 44 } as const

export const radius = { bubble: 18, composer: 18, panel: 14, control: 10, key: 8, code: 8, inline: 4, pill: 999 } as const

export const motion = {
  fastMs: 150,
  mediumMs: 260,
  /** A streamed word cools from heat to text (Studio.css --dur-heat). */
  heatMs: 900,
  /** ASCII cells cool (ascii-heat.ts HEAT_COOL_S). */
  asciiCoolMs: 700,
} as const

/** `#rrggbb` or `rgba(r, g, b, a)` → [r, g, b, a] (0-255, 0-1). */
const parsed = new Map<string, [number, number, number, number]>()

export function parseColor(c: string): [number, number, number, number] {
  const known = parsed.get(c)
  if (known) return known
  const rgba = parseColorUncached(c)
  if (parsed.size > 512) parsed.clear()
  parsed.set(c, rgba)
  return rgba
}

function parseColorUncached(c: string): [number, number, number, number] {
  const hex = /^#([0-9a-f]{6})$/i.exec(c)?.[1]
  if (hex) return [0, 2, 4].map((k) => parseInt(hex.slice(k, k + 2), 16)).concat(1) as [number, number, number, number]
  const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(c)
  if (!m) throw new Error(`unsupported colour ${c}`)
  return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])]
}

// A lookup table: Hermes runs radix conversion (toString(16)) on the slow path, and this runs per colour.
const HEX2 = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))
const hex2 = (n: number) => HEX2[Math.round(Math.max(0, Math.min(255, n)))]!

/** `a` mixed `t` of the way to `b`, as `#rrggbb` (alpha composited over nothing: both solid). */
export function mix(a: string, b: string, t: number): string {
  const x = parseColor(a)
  const y = parseColor(b)
  const k = Math.max(0, Math.min(1, t))
  return `#${hex2(x[0]! + (y[0]! - x[0]!) * k)}${hex2(x[1]! + (y[1]! - x[1]!) * k)}${hex2(x[2]! + (y[2]! - x[2]!) * k)}`
}

/** A translucent colour as the solid it reads as over `under`. */
export function over(top: string, under: string): string {
  const [r, g, b, a] = parseColor(top)
  const [ur, ug, ub] = parseColor(under)
  return `#${[r * a + ur * (1 - a), g * a + ug * (1 - a), b * a + ub * (1 - a)].map(hex2).join('')}`
}

function luminance(c: string): number {
  const [r, g, b] = parseColor(c).map((v, i) => (i < 3 ? v / 255 : v)) as [number, number, number, number]
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

/** WCAG 2.2 contrast ratio between two solid colours. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m) as [number, number]
  return (x + 0.05) / (y + 0.05)
}
