// Writes src/assets/icons/providers/*.svg from the desktop's vendored marks
// (gg-app/src/provider-marks.ts: @lobehub/icons-static-svg 1.107.0, MIT, and
// Simple Icons 16.40.0, CC0, for Xiaomi). The marks are their owners' trademarks,
// used to name each provider.
// Usage: bun scripts/gen-provider-marks.ts path/to/gg-app/src/provider-marks.ts
//   <name>.svg        the plain mark, solid black, tinted natively
//   <name>-color.svg  the brand's colours, drawn as they are; parts in the text's
//                     colour (Kimi's K) are left out, so the plain mark goes underneath
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const source = process.argv[2]
if (!source) throw new Error('Pass the path to gg-app/src/provider-marks.ts')
const { PROVIDER_MARKS } = (await import(resolve(source))) as { PROVIDER_MARKS: Record<string, { plain: string; color?: string }> }

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'assets', 'icons', 'providers')
mkdirSync(out, { recursive: true })
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">${body}</svg>\n`

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/
const ARGS: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 }

/** Path data with every number spelled out: CoreSVG can't read packed arc flags (`a1 1 0 00-.9 0`). */
export function spellPath(d: string): string {
  const out: string[] = []
  let i = 0
  let cmd = ''
  let arg = 0
  while (i < d.length) {
    const ch = d[i]!
    if (/[\s,]/.test(ch)) {
      i++
      continue
    }
    if (/[a-zA-Z]/.test(ch)) {
      cmd = ch
      arg = 0
      out.push(ch)
      i++
      continue
    }
    const n = ARGS[cmd.toLowerCase()] ?? 0
    const k = n > 0 ? arg % n : 0
    // An arc's 4th and 5th numbers are one-digit flags, written with no separator.
    if (cmd.toLowerCase() === 'a' && (k === 3 || k === 4)) {
      out.push(ch)
      i++
    } else {
      const m = NUMBER.exec(d.slice(i))
      if (!m) throw new Error(`bad path data at ${i}: ${d.slice(i, i + 20)}`)
      out.push(m[0])
      i += m[0].length
    }
    arg++
  }
  return out.join(' ')
}

const spell = (markup: string) => markup.replace(/ d="([^"]*)"/g, (_, d: string) => ` d="${spellPath(d)}"`)

const names: string[] = []
for (const [name, mark] of Object.entries(PROVIDER_MARKS)) {
  writeFileSync(join(out, `${name}.svg`), svg(spell(mark.plain.replaceAll('currentColor', '#000000'))))
  names.push(name)
  if (!mark.color) continue
  // Gradient ids are per copy on the desktop; one file per mark needs only one.
  const color = mark.color.replaceAll('_R_0_', name).replace(/<path\b[^>]*fill="currentColor"[^>]*>(?:<\/path>)?/g, '')
  writeFileSync(join(out, `${name}-color.svg`), svg(spell(color)))
  names.push(`${name}-color`)
}
writeFileSync(
  join(out, 'LICENSE'),
  `Provider marks from @lobehub/icons-static-svg 1.107.0 (MIT, © LobeHub) and, for
Xiaomi, Simple Icons 16.40.0 (CC0), as vendored by the desktop app
(gg-app/src/provider-marks.ts). The marks are their owners' trademarks, used only
to name each provider.
`,
)
console.log(`wrote ${names.length} marks to ${out}: ${names.join(', ')}`)
