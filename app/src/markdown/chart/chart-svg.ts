// A parsed chart as static markup (desktop ChatChart.tsx, without hover): an SVG plot with
// its axes and a legend, shown in a WebPage. The numbers also sit in a table for VoiceOver.

import { escapeHtml } from '../html-preview'
import { chartDate, chartNumber, type ChartCell, type ChartSpec } from './chat-chart'
import { arcPath, axisFormat, barPath, chartTime, dateFormat, evenIndexes, niceScale, smoothPath, tickCount, unitFormat, type Format } from './chart-geometry'

// Sizes from the desktop's charts.
const TOP = 12
const RIGHT = 12
const BOTTOM = 28
const LABEL_GAP = 10
const X_TICK_SPACING = 88
const BAND_INNER = 0.32
const BAND_OUTER = 0.16
const GROUP_GAP = 4
const GROUPED_MAX = 28
const SINGLE_MAX = 40
const STACK_GAP = 2
const BAR_RADIUS = 4
const DOT = 3
const CATEGORY_LABEL_MAX = 120
const PIE_MAX = 240
const PIE_INNER = 0.62
const PIE_PAD = 0.012
const FONT = 11
/** A character's rough width at FONT. */
const CHAR = 6.5

export interface ChartInks {
  /** Up to eight series colours, in order; the rest take `other`. */
  series: readonly string[]
  other: string
  text: string
  muted: string
  grid: string
  baseline: string
}

const amount = (cell: ChartCell | undefined): number | null => (typeof cell === 'number' && Number.isFinite(cell) ? cell : null)
const n = (v: number): string => String(Math.round(v * 10) / 10)
/** The widest of some labels, roughly, at FONT. */
const widest = (labels: readonly string[]): number => labels.reduce((w, l) => Math.max(w, l.length * CHAR), 0)

/** The chart as markup `width` px wide: a legend, the drawing and a hidden data table. */
export function chartMarkup(spec: ChartSpec, width: number, inks: ChartInks): string {
  const format = unitFormat(spec.unit)
  const color = (i: number): string => inks.series[i] ?? inks.other
  const body = spec.type === 'pie' ? pieMarkup(spec, width, inks, color, format) : seriesMarkup(spec, width, inks, color)
  return [
    `<style>${styles(inks)}</style>`,
    `<figure class="chart">`,
    body,
    dataTable(spec, format),
    '</figure>',
  ].join('')
}

function styles(inks: ChartInks): string {
  return [
    '.chart{margin:0;font:11px/1.3 -apple-system,system-ui,sans-serif;color:' + inks.text + '}',
    '.legend{display:flex;flex-wrap:wrap;gap:4px 14px;margin:0 0 8px;padding:0;list-style:none}',
    '.legend li{display:flex;align-items:center;gap:6px;font-size:12px}',
    '.sw{width:8px;height:8px;border-radius:2px;flex:none}',
    '.pie{display:flex;flex-direction:column;align-items:center;gap:12px}',
    '.pie .legend{flex-direction:column;align-self:stretch;gap:6px}',
    '.pie .legend li{display:grid;grid-template-columns:8px 1fr auto auto;gap:8px}',
    '.amt{font-variant-numeric:tabular-nums}',
    '.share{color:' + inks.muted + ';font-variant-numeric:tabular-nums;min-width:44px;text-align:right}',
    '.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}',
  ].join('')
}

function dataTable(spec: ChartSpec, format: Format): string {
  const head = spec.columns.map((name, i) => `<th scope="col">${escapeHtml(name || `Column ${i + 1}`)}</th>`).join('')
  const rows = spec.rows
    .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(typeof cell === 'number' ? format(cell) : (cell ?? '—'))}</td>`).join('')}</tr>`)
    .join('')
  return `<table class="sr">${spec.title ? `<caption>${escapeHtml(spec.title)}</caption>` : ''}<thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`
}

function legend(items: readonly { label: string; color: string; extra?: string }[]): string {
  return `<ul class="legend" aria-hidden="true">${items
    .map((item) => `<li><span class="sw" style="background:${item.color}"></span><span>${escapeHtml(item.label)}</span>${item.extra ?? ''}</li>`)
    .join('')}</ul>`
}

const text = (x: number, y: number, body: string, attrs: string): string => `<text x="${n(x)}" y="${n(y)}" ${attrs}>${escapeHtml(body)}</text>`

/** A label no wider than `room` px. */
function clip(label: string, room: number): string {
  const most = Math.max(1, Math.floor(room / CHAR))
  return label.length <= most ? label : `${label.slice(0, Math.max(1, most - 1))}…`
}

type XKind = 'date' | 'number' | 'label'

function xKind(spec: ChartSpec): XKind {
  if (spec.type === 'bar') return 'label'
  const cells = spec.rows.map((row) => String(row[0] ?? ''))
  if (cells.every((cell) => chartDate(cell) !== undefined)) return 'date'
  if (cells.every((cell) => typeof chartNumber(cell) === 'number')) return 'number'
  return 'label'
}

/** A bar from `from` to `to` along the value axis, `offset`/`thick` across it. */
function shapeBar(from: number, to: number, offset: number, thick: number, positive: boolean, horizontal: boolean, radius: number): string {
  const lo = Math.min(from, to)
  const length = Math.abs(to - from)
  return horizontal ? barPath(lo, offset, length, thick, positive ? 'right' : 'left', radius) : barPath(offset, lo, thick, length, positive ? 'top' : 'bottom', radius)
}

function seriesMarkup(spec: ChartSpec, width: number, inks: ChartInks, color: (i: number) => string): string {
  const series = spec.columns.slice(1).map((name, index) => ({ column: index + 1, label: name || `Series ${index + 1}`, color: color(index) }))
  const rows = spec.rows
  const labels = rows.map((row) => String(row[0] ?? ''))
  const isBar = spec.type === 'bar'
  const horizontal = isBar && spec.horizontal
  const stacked = isBar && spec.stacked
  const height = horizontal ? Math.round(Math.min(Math.max(rows.length * 32 + TOP + BOTTOM, 150), 480)) : Math.round(Math.min(Math.max(width / 1.8, 170), 300))

  // Value range: each series' values, or each row's stacked totals above and below zero.
  const values = stacked
    ? rows.flatMap((row) => {
        let up = 0
        let down = 0
        for (const s of series) {
          const v = amount(row[s.column]) ?? 0
          if (v >= 0) up += v
          else down += v
        }
        return [up, down]
      })
    : rows.flatMap((row) => series.map((s) => amount(row[s.column])).filter((v): v is number => v !== null))
  const includeZero = isBar || spec.type === 'area'

  const categoryRoom = horizontal ? Math.min(CATEGORY_LABEL_MAX, widest(labels)) : 0
  const plotH = height - TOP - BOTTOM
  const valueLength = horizontal ? width - categoryRoom - LABEL_GAP - RIGHT : plotH
  const scale = niceScale(values, horizontal ? Math.min(6, Math.max(2, Math.floor(valueLength / X_TICK_SPACING))) : tickCount(plotH), includeZero)
  const axis = axisFormat(spec.unit, scale.ticks)
  const tickLabels = scale.ticks.map(axis)
  const left = horizontal ? categoryRoom + LABEL_GAP : widest(tickLabels) + LABEL_GAP
  const plotW = Math.max(1, width - left - RIGHT)
  const span = scale.hi - scale.lo || 1
  const valueAt = (v: number): number => (horizontal ? left + ((v - scale.lo) / span) * plotW : TOP + ((scale.hi - v) / span) * plotH)
  const zero = valueAt(Math.min(Math.max(0, scale.lo), scale.hi))

  // Categories: bands for bars, points for lines.
  const bandLength = horizontal ? plotH : plotW
  const step = bandLength / Math.max(1, rows.length - BAND_INNER + 2 * BAND_OUTER)
  const band = step * (1 - BAND_INNER)
  const bandStart = (i: number): number => (horizontal ? TOP : left) + step * BAND_OUTER + i * step
  const kind = xKind(spec)
  const xValues = rows.map((row) => {
    const cell = String(row[0] ?? '')
    if (kind === 'date') return chartTime(chartDate(cell)!).getTime()
    if (kind === 'number') return chartNumber(cell) as number
    return 0
  })
  const xLo = Math.min(...xValues)
  const xSpan = Math.max(...xValues) - xLo
  const centres = rows.map((_, i) => {
    if (isBar) return bandStart(i) + band / 2
    if (rows.length === 1) return left + plotW / 2
    if (kind !== 'label' && xSpan > 0) return left + ((xValues[i]! - xLo) / xSpan) * plotW
    return left + (i / (rows.length - 1)) * plotW
  })
  const dateLabel = kind === 'date' ? dateFormat(xSpan) : null
  const categoryText = (i: number): string => (dateLabel ? dateLabel(new Date(xValues[i]!)) : labels[i]!)
  const fitsAll = isBar && (horizontal || step >= Math.min(widest(labels), 110) + 8)
  const categoryTicks = fitsAll ? rows.map((_, i) => i) : evenIndexes(rows.length, Math.max(2, Math.floor(plotW / X_TICK_SPACING)))

  const parts: string[] = []
  if (spec.type === 'area') {
    parts.push(
      `<defs>${series
        .map((s) => `<linearGradient id="fill-${s.column}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity="0.28"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient>`)
        .join('')}</defs>`,
    )
  }
  for (const tick of scale.ticks) {
    if (tick === 0) continue
    const at = valueAt(tick)
    parts.push(
      horizontal
        ? `<line x1="${n(at)}" x2="${n(at)}" y1="${TOP}" y2="${n(TOP + plotH)}" stroke="${inks.grid}" stroke-dasharray="4 4"/>`
        : `<line x1="${n(left)}" x2="${n(left + plotW)}" y1="${n(at)}" y2="${n(at)}" stroke="${inks.grid}" stroke-dasharray="4 4"/>`,
    )
  }

  if (isBar) {
    rows.forEach((row, i) => {
      const start = bandStart(i)
      if (stacked) {
        const thick = Math.min(SINGLE_MAX, band)
        const offset = start + (band - thick) / 2
        let up = 0
        let down = 0
        let lastUp = -1
        let lastDown = -1
        series.forEach((s, j) => {
          const v = amount(row[s.column]) ?? 0
          if (v > 0) lastUp = j
          if (v < 0) lastDown = j
        })
        series.forEach((s, j) => {
          const v = amount(row[s.column])
          if (!v) return
          const base = v > 0 ? up : down
          const first = v > 0 ? up === 0 : down === 0
          if (v > 0) up += v
          else down += v
          let a = valueAt(base)
          const b = valueAt(base + v)
          // A hairline between stacked pieces.
          if (!first && Math.abs(b - a) > STACK_GAP) a += Math.sign(b - a) * STACK_GAP
          const outer = j === (v > 0 ? lastUp : lastDown)
          parts.push(`<path d="${shapeBar(a, b, offset, thick, v > 0, horizontal, outer ? BAR_RADIUS : 0)}" fill="${s.color}"/>`)
        })
      } else {
        const k = series.length
        const thick = k <= 1 ? Math.min(SINGLE_MAX, band) : Math.min(GROUPED_MAX, (band - GROUP_GAP * (k - 1)) / k)
        const group = k * thick + (k - 1) * GROUP_GAP
        series.forEach((s, j) => {
          const v = amount(row[s.column])
          if (v === null) return
          const offset = start + (band - group) / 2 + j * (thick + GROUP_GAP)
          parts.push(`<path d="${shapeBar(zero, valueAt(v), offset, thick, v >= 0, horizontal, BAR_RADIUS)}" fill="${s.color}"/>`)
        })
      }
    })
  } else {
    // One path per unbroken run: a gap splits the line.
    for (const s of series) {
      const runs: [number, number][][] = [[]]
      rows.forEach((row, i) => {
        const v = amount(row[s.column])
        if (v === null) {
          if (runs[runs.length - 1]!.length) runs.push([])
        } else runs[runs.length - 1]!.push([centres[i]!, valueAt(v)])
      })
      for (const run of runs.filter((r) => r.length > 0)) {
        const line = smoothPath(run)
        if (spec.type === 'area' && run.length > 1) {
          parts.push(`<path d="${line}L${run[run.length - 1]![0]},${zero}L${run[0]![0]},${zero}Z" fill="url(#fill-${s.column})"/>`)
        }
        parts.push(
          run.length > 1
            ? `<path d="${line}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
            : `<circle cx="${n(run[0]![0])}" cy="${n(run[0]![1])}" r="${DOT}" fill="${s.color}"/>`,
        )
      }
    }
  }
  parts.push(
    horizontal
      ? `<line x1="${n(zero)}" x2="${n(zero)}" y1="${TOP}" y2="${n(TOP + plotH)}" stroke="${inks.baseline}"/>`
      : `<line x1="${n(left)}" x2="${n(left + plotW)}" y1="${n(zero)}" y2="${n(zero)}" stroke="${inks.baseline}"/>`,
  )

  // Labels: value ticks, then categories, kept inside the drawing.
  const label = `font-size="${FONT}" fill="${inks.muted}"`
  scale.ticks.forEach((tick, i) => {
    const at = valueAt(tick)
    const body = tickLabels[i]!
    if (horizontal) {
      const half = (body.length * CHAR) / 2
      parts.push(text(Math.min(Math.max(at, half), width - half), TOP + plotH + 16, body, `${label} text-anchor="middle"`))
    } else parts.push(text(left - LABEL_GAP, at, body, `${label} text-anchor="end" dominant-baseline="middle"`))
  })
  for (const i of categoryTicks) {
    if (horizontal) {
      parts.push(text(left - LABEL_GAP, centres[i]!, clip(labels[i]!, categoryRoom), `${label} text-anchor="end" dominant-baseline="middle"`))
    } else {
      const body = fitsAll ? clip(categoryText(i), step) : categoryText(i)
      const half = (body.length * CHAR) / 2
      parts.push(text(Math.min(Math.max(centres[i]!, half), width - half), TOP + plotH + 16, body, `${label} text-anchor="middle"`))
    }
  }

  return [
    series.length > 1 ? legend(series) : '',
    `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true" style="display:block;font-variant-numeric:tabular-nums">`,
    parts.join(''),
    '</svg>',
  ].join('')
}

function pieMarkup(spec: ChartSpec, width: number, inks: ChartInks, color: (i: number) => string, format: Format): string {
  const size = Math.max(150, Math.min(PIE_MAX, width))
  const entries = spec.rows.map((row, index) => ({ label: String(row[0] ?? ''), value: Math.max(0, amount(row[1]) ?? 0), color: color(index) }))
  const total = entries.reduce((sum, e) => sum + e.value, 0)
  const outer = size / 2 - 4
  const inner = outer * PIE_INNER
  const centre = size / 2
  const drawn = entries.filter((e) => e.value > 0).length
  const pad = drawn > 1 ? PIE_PAD / 2 : 0
  const percent = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
  const share = (value: number): string => (total > 0 ? `${percent.format((value / total) * 100)}%` : '0%')
  let at = 0
  const slices: string[] = []
  for (const e of entries) {
    const sweep = total > 0 ? (e.value / total) * Math.PI * 2 : 0
    const start = at + pad
    const end = at + sweep - pad
    at += sweep
    if (end > start) slices.push(`<path d="${arcPath(centre, centre, inner, outer, start, end)}" fill="${e.color}"/>`)
  }
  return [
    '<div class="pie">',
    `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true" style="display:block">`,
    slices.join(''),
    text(centre, centre - 4, format(total), `font-size="18" font-weight="600" fill="${inks.text}" text-anchor="middle" style="font-variant-numeric:tabular-nums"`),
    text(centre, centre + 14, spec.columns[1] || 'Total', `font-size="${FONT}" fill="${inks.muted}" text-anchor="middle"`),
    '</svg>',
    legend(entries.map((e) => ({ label: e.label, color: e.color, extra: `<span class="amt">${escapeHtml(format(e.value))}</span><span class="share">${share(e.value)}</span>` }))),
    '</div>',
  ].join('')
}
