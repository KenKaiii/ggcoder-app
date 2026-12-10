import { describe, expect, test } from 'bun:test'
import { asciiTitle, TITLE_HOLD_S, TITLE_MAX_COLS, TITLE_ROWS } from './title'

describe('asciiTitle', () => {
  const title = asciiTitle('CHANNELS')

  test('the formed word fills every row to the same width, with no slack on the right', () => {
    const rows = title.still.split('\n')
    expect(rows).toHaveLength(TITLE_ROWS)
    for (const r of rows) expect(Array.from(r)).toHaveLength(title.cols)
    expect(rows.some((r) => r.trimEnd().length === title.cols)).toBe(true)
  })

  test("every page's title fits the shared width", () => {
    for (const word of ['CHANNELS', 'NEW CHANNEL', 'SETTINGS']) expect(asciiTitle(word).cols).toBeLessThanOrEqual(TITLE_MAX_COLS)
  })

  test('starts as dust and ends formed', () => {
    expect(title.at(0).done).toBe(false)
    expect(title.at(0).text).not.toBe(title.still)
    expect(title.at(title.seconds)).toEqual({ text: title.still, done: true })
  })

  test('forms, rests, then crumbles and forms again', () => {
    const p = asciiTitle('CHANNELS')
    const frames: string[] = []
    let rested = false
    for (let i = 0; i < 400; i++) {
      const { text, restLeft } = p.step(0.05)
      frames.push(text)
      if (restLeft > 0) rested = true
    }
    expect(rested).toBe(true)
    const firstRest = frames.indexOf(title.still)
    expect(firstRest).toBeGreaterThan(0)
    // After the hold, the formed word breaks up before resting again.
    const after = frames.slice(firstRest + Math.round(TITLE_HOLD_S / 0.05) + 5)
    expect(after.some((f) => f !== title.still)).toBe(true)
    expect(after.at(-1)).toBe(title.still)
  })
})
