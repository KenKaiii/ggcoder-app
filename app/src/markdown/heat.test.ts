import { describe, expect, test } from 'bun:test'
import { heatRuns, heatSpans } from './heat'

describe('streaming heat', () => {
  test('only chunks still cooling count, measured from the end', () => {
    const spans = heatSpans([{ from: 0, at: 0 }, { from: 6, at: 800 }, { from: 10, at: 1000 }], 14, 1000, 900)
    expect(spans.map((s) => s.fromEnd)).toEqual([8, 4])
    expect(spans[1]!.cooling).toBe(0)
  })

  test('the newest tail is pure heat, older warm text is mixed, the rest stays plain', () => {
    const runs = heatRuns(
      [{ text: 'Hello ' }, { text: 'bold', bold: true }, { text: ' end' }],
      [
        { fromEnd: 8, cooling: 0.5 },
        { fromEnd: 4, cooling: 0 },
      ],
      '#ff0000',
      '#0000ff',
    )
    expect(runs).toEqual([
      { text: 'Hello ' },
      { text: 'bold', bold: true, color: '#800080' },
      { text: ' end', color: '#ff0000' },
    ])
    expect(heatRuns([{ text: 'x' }], [], '#f00', '#00f')).toEqual([{ text: 'x' }])
  })
})
