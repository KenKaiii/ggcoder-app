import { describe, expect, test } from 'bun:test'
import { contrast, mix, over, palettes, parseColor, playOnTint, playTints } from './tokens'

describe('palette contrast (WCAG 2.2 AA)', () => {
  for (const [name, c] of Object.entries(palettes)) {
    const surfaces = {
      glass: c.glass,
      panel: c.panel,
      field: c.field,
      raised: c.raised,
      wash: over(c.wash, c.glass),
      washStrong: over(c.washStrong, c.glass),
      well: over(c.well, c.panel),
      code: over(c.codeBg, c.glass),
    }
    for (const [ink, color] of Object.entries({ text: c.text, textSecondary: c.textSecondary, textMuted: c.textMuted, textDim: c.textDim })) {
      for (const [surface, fill] of Object.entries(surfaces)) {
        test(`${name}: ${ink} on ${surface} ≥ 4.5`, () => {
          expect(contrast(color, fill)).toBeGreaterThanOrEqual(4.5)
        })
      }
    }
    test(`${name}: heat holds 4.5 on glass, panel and field`, () => {
      for (const fill of [c.glass, c.panel, c.field]) expect(contrast(c.heat, fill)).toBeGreaterThanOrEqual(4.5)
    })
    test(`${name}: error holds 4.5 on glass and panel`, () => {
      for (const fill of [c.glass, c.panel]) expect(contrast(c.error, fill)).toBeGreaterThanOrEqual(4.5)
    })
    test(`${name}: output box text (text, secondary, muted) holds 4.5 on wash soft over the panel`, () => {
      for (const ink of [c.text, c.textSecondary, c.textMuted]) expect(contrast(ink, over(c.washSoft, c.panel))).toBeGreaterThanOrEqual(4.5)
    })
    test(`${name}: warning holds 4.5 on glass and panel`, () => {
      for (const fill of [c.glass, c.panel]) expect(contrast(c.warning, fill)).toBeGreaterThanOrEqual(4.5)
    })
    test(`${name}: paired inks on their fills`, () => {
      expect(contrast(c.onBright, c.bright)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(c.onHeat, c.heat)).toBeGreaterThanOrEqual(4.5)
    })
    test(`${name}: hairline is a quiet boundary, not a hard border`, () => {
      expect(contrast(over(c.hairline, c.glass), c.glass)).toBeLessThan(1.5)
    })
    test(`${name}: border is visible on the glass`, () => {
      expect(contrast(over(c.border, c.glass), c.glass)).toBeGreaterThanOrEqual(1.5)
    })
  }
})

describe('colour helpers', () => {
  test('parse, mix and composite', () => {
    expect(parseColor('#ff7a59')).toEqual([255, 122, 89, 1])
    expect(parseColor('rgba(10, 20, 40, 0.5)')).toEqual([10, 20, 40, 0.5])
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080')
    expect(mix('#ff7a59', '#dfe5eb', 0)).toBe('#ff7a59')
    expect(mix('#ff7a59', '#dfe5eb', 1)).toBe('#dfe5eb')
    expect(over('rgba(255, 255, 255, 0.5)', '#000000')).toBe('#808080')
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5)
  })
})

describe('mix output', () => {
  test('hex channels round and clamp exactly as before', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080')
    expect(mix('#102030', '#f0e0d0', 0)).toBe('#102030')
    expect(mix('#102030', '#f0e0d0', 1)).toBe('#f0e0d0')
    expect(mix('#000000', '#ffffff', 2)).toBe('#ffffff')
  })
})

describe("Play's tints", () => {
  for (const [name, c] of Object.entries(palettes) as [keyof typeof palettes, (typeof palettes)['dark']][]) {
    for (const [tint, color] of Object.entries(playTints[name])) {
      test(`${name}: ${tint} dots hold 3:1 on glass, panel and raised`, () => {
        for (const fill of [c.glass, c.panel, c.raised]) expect(contrast(color, fill)).toBeGreaterThanOrEqual(3)
      })
      test(`${name}: a ${tint} name reads as text on glass and panel`, () => {
        for (const fill of [c.glass, c.panel]) expect(contrast(color, fill)).toBeGreaterThanOrEqual(4.5)
      })
      test(`${name}: your bubble's text holds 4.5 on ${tint}`, () => {
        expect(contrast(playOnTint[name], color)).toBeGreaterThanOrEqual(4.5)
      })
    }
  }
})

describe('preview cards (charts and diagrams)', () => {
  for (const [name, c] of Object.entries(palettes) as [keyof typeof palettes, (typeof palettes)['dark']][]) {
    const card = over(c.codeBg, c.glass)
    test(`${name}: chart series hold 3:1 on the card`, () => {
      for (const tint of ['sky', 'butter', 'sage', 'lilac', 'sand', 'mint', 'rose', 'peri', 'steel'] as const) {
        expect(contrast(playTints[name][tint], card)).toBeGreaterThanOrEqual(3)
      }
    })
    test(`${name}: chart labels and diagram text read on the card`, () => {
      for (const ink of [c.textMuted, c.textSecondary, c.textDim]) expect(contrast(ink, card)).toBeGreaterThanOrEqual(4.5)
    })
    test(`${name}: diagram wires, boxes and arrows hold 3:1 on the card`, () => {
      for (const t of [0.48, 0.42, 0.34]) expect(contrast(mix(c.text, card, t), card)).toBeGreaterThanOrEqual(3)
    })
  }
})
