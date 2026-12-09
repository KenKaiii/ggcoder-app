// Writes src/assets/icons/solar/*.svg from the pinned @iconify-json/solar package,
// as the desktop's gg-app/scripts/gen-solar-icons.mjs does: Solar Icons by 480 Design, CC BY 4.0.
// Usage: bun scripts/gen-solar-icons.ts [path/to/icons.json]
// Without a path it fetches the tarball with `npm pack` into a temp dir (nothing is installed).
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const VERSION = '1.2.18'

/** Our name → Solar id; the desktop's choice wherever it has one. */
const ICONS: Record<string, string> = {
  camera: 'camera-linear',
  check: 'check-linear',
  chevronDown: 'alt-arrow-down-linear',
  chevronRight: 'alt-arrow-right-linear',
  close: 'close-linear',
  copy: 'copy-linear',
  file: 'file-text-linear',
  menu: 'hamburger-menu-linear',
  more: 'menu-dots-linear',
  paste: 'clipboard-linear',
  photo: 'gallery-linear',
  plus: 'add-linear',
  send: 'arrow-up-linear',
  settings: 'settings-linear',
  spark: 'magic-stick-3-linear',
  stop: 'stop-bold',
  window: 'window-frame-linear',
  globe: 'global-linear',
  phone: 'smartphone-linear',
  monitor: 'monitor-linear',
  terminal: 'code-square-linear',
  play: 'play-linear',
  add: 'add-linear',
  cross: 'close-circle-linear',
  skill: 'magic-stick-3-linear',
  download: 'download-minimalistic-linear',
  list: 'list-linear',
  warn: 'danger-triangle-linear',
  server: 'server-2-linear',
  branch: 'git-branch-linear',
  wrap: 'square-forward-linear',
  back: 'alt-arrow-left-linear',
  find: 'magnifier-linear',
}

/** The status glyph's done check draws heavier than the circled × (desktop Studio.css `.g svg[data-icon="check"]`). */
const VARIANTS: Record<string, { from: string; strokeWidth: number }> = {
  tick: { from: 'check-linear', strokeWidth: 2.25 },
}

function loadIcons(path: string | undefined): { icons: Record<string, { body: string }>; aliases?: Record<string, { parent: string }>; width?: number; height?: number } {
  if (path) return JSON.parse(readFileSync(path, 'utf8'))
  const dir = mkdtempSync(join(tmpdir(), 'solar-'))
  try {
    const tgz = execFileSync('npm', ['pack', `@iconify-json/solar@${VERSION}`, '--silent'], { cwd: dir, encoding: 'utf8' }).trim().split('\n').pop()!
    execFileSync('tar', ['-xzf', tgz, 'package/icons.json'], { cwd: dir })
    return JSON.parse(readFileSync(join(dir, 'package', 'icons.json'), 'utf8'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const set = loadIcons(process.argv[2])
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'assets', 'icons', 'solar')
mkdirSync(out, { recursive: true })
const size = set.width ?? 24
for (const [name, id] of Object.entries(ICONS)) {
  // Some ids are aliases of another icon.
  const icon = set.icons[id] ?? set.icons[set.aliases?.[id]?.parent ?? '']
  if (!icon) throw new Error(`Solar has no ${id}`)
  // Tinted natively, like the rest: solid black ink, recoloured by tintColor.
  const body = icon.body.replaceAll('currentColor', '#000000')
  writeFileSync(join(out, `${name}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${set.height ?? size}">${body}</svg>\n`)
}
for (const [name, { from, strokeWidth }] of Object.entries(VARIANTS)) {
  const icon = set.icons[from]
  if (!icon) throw new Error(`Solar has no ${from}`)
  const body = icon.body.replaceAll('currentColor', '#000000').replace(/stroke-width="[\d.]+"/g, `stroke-width="${strokeWidth}"`)
  writeFileSync(join(out, `${name}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${set.height ?? size}">${body}</svg>\n`)
}
writeFileSync(
  join(out, 'LICENSE'),
  `Solar Icons by 480 Design (https://github.com/480-Design/Solar-Icon-Set),
via @iconify-json/solar ${VERSION}, under the Creative Commons Attribution 4.0
International License (https://creativecommons.org/licenses/by/4.0/).
"Solar Icons by 480 Design."
`,
)
console.log(`wrote ${Object.keys(ICONS).length + Object.keys(VARIANTS).length} icons to ${out}`)
