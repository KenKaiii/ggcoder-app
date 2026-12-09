import { describe, expect, test } from 'bun:test'
import { texToText } from './tex'

describe('TeX as text', () => {
  test('letters, operators and relations', () => {
    expect(texToText('a+b=c')).toBe('a + b = c')
    expect(texToText('\\alpha \\leq \\beta')).toBe('α ≤ β')
    expect(texToText('x \\times y \\cdot z')).toBe('x × y · z')
    expect(texToText('-1')).toBe('−1')
    expect(texToText('a = -b')).toBe('a = −b')
  })

  test('super- and subscripts, unicode where it has them', () => {
    expect(texToText('E=mc^2')).toBe('E = mc²')
    expect(texToText('x_{i+1}')).toBe('xᵢ₊₁')
    expect(texToText('a_1^2')).toBe('a₁²')
    expect(texToText('e^{i\\pi}')).toBe('e^(iπ)')
    expect(texToText('90^\\circ')).toBe('90°')
  })

  test('fractions, roots and sums', () => {
    expect(texToText('\\frac{a+b}{2}')).toBe('(a + b)/2')
    expect(texToText('\\frac{1}{2}')).toBe('1/2')
    expect(texToText('\\sqrt{x+1}')).toBe('√(x + 1)')
    expect(texToText('\\sqrt[3]{x}')).toBe('∛x')
    expect(texToText('\\sum_{i=1}^{n} i')).toBe('∑ᵢ₌₁ⁿi')
  })

  test('text, functions, blackboard letters and accents', () => {
    expect(texToText('\\text{if } x > 0')).toBe('if x > 0')
    expect(texToText('\\sin x + \\cos(x)')).toBe('sin x + cos(x)')
    expect(texToText('x \\in \\mathbb{R}')).toBe('x ∈ ℝ')
    expect(texToText('\\hat{x}')).toBe('x\u0302')
    expect(texToText('\\left( \\frac{a}{b} \\right)')).toBe('(a/b)')
  })

  test('environments become lines or matrices', () => {
    expect(texToText('\\begin{aligned} a &= b \\\\ c &= d \\end{aligned}')).toBe('a = b\nc = d')
    expect(texToText('\\begin{pmatrix} 1 & 0 \\\\ 0 & 1 \\end{pmatrix}')).toBe('(1 0; 0 1)')
  })

  test("TeX it can't read is null, so it shows as written", () => {
    expect(texToText('\\unknowncommand{x}')).toBe(null)
    expect(texToText('\\frac{a}')).toBe(null)
    expect(texToText('{a')).toBe(null)
    expect(texToText('   ')).toBe(null)
  })
})
