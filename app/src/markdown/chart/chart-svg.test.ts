import { describe, expect, test } from 'bun:test'
import { chartMarkup, type ChartInks } from './chart-svg'
import { parseChart, type ChartSpec } from './chat-chart'

const INKS: ChartInks = { series: ['#5aa9ff', '#ffc940', '#4fd47e'], other: '#8fb6dc', text: '#dfe5eb', muted: '#9da5af', grid: '#333', baseline: '#555' }

function spec(source: string): ChartSpec {
  const parsed = parseChart(source)
  if (!parsed.ok) throw new Error(parsed.error)
  return parsed.spec
}

const count = (markup: string, pattern: RegExp): number => markup.match(pattern)?.length ?? 0
const xs = (markup: string): number[] => [...markup.matchAll(/<text x="([\d.-]+)"/g)].map((m) => Number(m[1]))

describe('chart markup', () => {
  test('draws a grouped bar per value, with a legend for more than one series', () => {
    const markup = chartMarkup(spec('type: bar\nmonth,Web,App\nJan,120,80\nFeb,140,95\nMar,90,60'), 340, INKS)
    expect(count(markup, /<path d="M[^"]*" fill="#5aa9ff"/g)).toBe(3)
    expect(count(markup, /<path d="M[^"]*" fill="#ffc940"/g)).toBe(3)
    expect(markup).toContain('<ul class="legend"')
    expect(markup).toContain('<svg width="340"')
  })

  test('stacks and lays bars sideways when asked', () => {
    const stacked = chartMarkup(spec('type: bar\nstacked: true\nq,A,B\nQ1,1,2\nQ2,3,4'), 320, INKS)
    expect(count(stacked, /<path /g)).toBe(4)
    const sideways = chartMarkup(spec('type: bar\nhorizontal: true\nteam,Score\nA very long team name indeed,3\nB,5'), 320, INKS)
    expect(sideways).toContain('…')
    expect(sideways).not.toContain('<ul class="legend"')
  })

  test('draws lines and filled areas, splitting a line at a gap', () => {
    const line = chartMarkup(spec('type: line\nday,Hits\n2026-01-01,4\n2026-01-02,\n2026-01-03,6\n2026-01-04,7'), 340, INKS)
    expect(count(line, /stroke-width="2"/g)).toBe(1)
    expect(count(line, /<circle /g)).toBe(1)
    const area = chartMarkup(spec('type: area\nx,Y\n1,2\n2,3\n3,5'), 340, INKS)
    expect(area).toContain('linearGradient')
    expect(area).toContain('fill="url(#fill-1)"')
  })

  test('draws a pie with its total, each slice and its share', () => {
    const markup = chartMarkup(spec('type: pie\nunit: %\nkind,Share\nA,50\nB,30\nC,20'), 340, INKS)
    expect(count(markup, /<path d="M[^"]*A/g)).toBe(3)
    expect(markup).toContain('100%')
    expect(markup).toContain('<span class="share">50%</span>')
  })

  test('keeps labels inside the drawing and escapes them', () => {
    const markup = chartMarkup(spec('type: bar\nname,Count\n<b>&co</b>,3\nwide label at the end,4'), 300, INKS)
    expect(markup).toContain('&lt;b&gt;&amp;co&lt;/b&gt;')
    expect(markup).not.toContain('<b>&co')
    for (const x of xs(markup)) {
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThanOrEqual(300)
    }
  })

  test('lists the numbers in a table for VoiceOver', () => {
    const markup = chartMarkup(spec('type: bar\ntitle: Revenue\nunit: USD\nmonth,Web\nJan,120'), 300, INKS)
    expect(markup).toContain('<caption>Revenue</caption>')
    expect(markup).toMatch(/<td>\$120(\.00)?<\/td>/)
  })
})
