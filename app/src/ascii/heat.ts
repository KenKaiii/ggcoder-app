// Coral heat for ASCII cells and streamed words (DESIGN.md › Heat): a cell
// whose shade grows denser goes hot, then warm, then plain; a word lands in
// heat and cools to the text colour.

/** Shades from empty to full, as the dissolve paints them. */
export const SHADES = ' .·░▒▓█'
export const ASCII_COOL_S = 0.7
// The splash's bead face grows · → • → ●, so those count as denser too.
const BEAD_SHADES: Readonly<Record<string, number>> = { '•': 4, '●': 6 }

// Block shades draw lighter than their name on screen (measured: ▓ in dark ink on the light panel is under 3:1),
// so titles set the letters' bodies solid and keep only ░ as a soft edge.
const SOLID: Readonly<Record<string, string>> = { '░': '▒', '▒': '█', '▓': '█' }

/** The letters' bodies (▒ ▓) solid, ░ edges one step up; dust and spaces stay. Same length, so heat levels still line up. */
export function solidShades(text: string): string {
  return text.replace(/[░▒▓]/g, (ch) => SOLID[ch]!)
}

export interface AsciiHeat {
  shade: Int8Array
  heat: Float32Array
}

export function createAsciiHeat(): AsciiHeat {
  return { shade: new Int8Array(0), heat: new Float32Array(0) }
}

/** Each character's paint level after this frame, `dt` seconds on: 0 plain, 1 warm, 2 hot. A new size starts cool. */
export function stepAsciiHeat(text: string, state: AsciiHeat, dt: number): Uint8Array {
  const n = text.length
  const resized = state.shade.length !== n
  if (resized) {
    state.shade = new Int8Array(n)
    state.heat = new Float32Array(n)
  }
  const cooling = Math.max(0, dt) / ASCII_COOL_S
  const levels = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const ch = text[i]!
    const shade = ch === '\n' ? -1 : (BEAD_SHADES[ch] ?? SHADES.indexOf(ch))
    const denser = !resized && shade > state.shade[i]!
    state.heat[i] = denser ? 1 : Math.max(0, state.heat[i]! - cooling)
    state.shade[i] = shade
    const h = state.heat[i]!
    levels[i] = h > 0.5 ? 2 : h > 0.12 ? 1 : 0
  }
  return levels
}

export function stillWarm(state: AsciiHeat): boolean {
  return state.heat.some((h) => h > 0.01)
}

/** Consecutive characters with one paint level, for one styled text run each. */
export function heatRuns(text: string, levels: ArrayLike<number>): { text: string; level: number }[] {
  const runs: { text: string; level: number }[] = []
  let start = 0
  for (let i = 1; i <= text.length; i++) {
    if (i < text.length && levels[i] === levels[start]) continue
    runs.push({ text: text.slice(start, i), level: levels[start] ?? 0 })
    start = i
  }
  return runs
}

/** How far a streamed word has cooled, 0 (fresh heat) to 1 (plain text), `ageMs` after it landed. */
export function wordCooling(ageMs: number, heatMs: number): number {
  if (ageMs <= 0) return 0
  if (ageMs >= heatMs) return 1
  const x = ageMs / heatMs
  // The desktop's ease-out (0.22, 1, 0.36, 1), close enough for a colour.
  return 1 - (1 - x) ** 3
}
