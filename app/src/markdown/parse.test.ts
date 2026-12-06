import { describe, expect, test } from 'bun:test'
import { parseBlocks, parseInline, runsText } from './parse'

describe('inline', () => {
  test('bold, italic, code, strike and links', () => {
    expect(parseInline('a **b** *c* `d` ~~e~~ [f](https://x.dev)')).toEqual([
      { text: 'a ' },
      { text: 'b', bold: true },
      { text: ' ' },
      { text: 'c', italic: true },
      { text: ' ' },
      { text: 'd', code: true },
      { text: ' ' },
      { text: 'e', strike: true },
      { text: ' ' },
      { text: 'f', link: 'https://x.dev' },
    ])
  })

  test('bare and angle URLs become links without trailing punctuation', () => {
    expect(parseInline('see https://gg.dev/a, then <https://b.dev>.')).toEqual([
      { text: 'see ' },
      { text: 'https://gg.dev/a', link: 'https://gg.dev/a' },
      { text: ', then ' },
      { text: 'https://b.dev', link: 'https://b.dev' },
      { text: '.' },
    ])
  })

  test('lone markers, snake_case and escapes stay literal', () => {
    expect(runsText(parseInline('2 * 3 = 6 and my_var_name'))).toBe('2 * 3 = 6 and my_var_name')
    expect(parseInline('my_var_name')).toEqual([{ text: 'my_var_name' }])
    expect(parseInline('\\*not italic\\*')).toEqual([{ text: '*not italic*' }])
    expect(parseInline('unclosed `tick')).toEqual([{ text: 'unclosed `tick' }])
  })

  test('code spans keep markdown inside them literal', () => {
    expect(parseInline('`**x**`')).toEqual([{ text: '**x**', code: true }])
  })
})

describe('blocks', () => {
  test('headings, paragraphs, rules and quotes', () => {
    const b = parseBlocks('# Title\n\nFirst line\nsecond line\n\n---\n\n> quoted\n> more')
    expect(b.map((x) => x.type)).toEqual(['heading', 'paragraph', 'rule', 'quote'])
    expect(b[0]).toMatchObject({ level: 1, runs: [{ text: 'Title' }] })
    expect(b[1]).toMatchObject({ runs: [{ text: 'First line\nsecond line' }] })
    expect(b[3]).toMatchObject({ runs: [{ text: 'quoted\nmore' }] })
  })

  test('lists with nesting, order, tasks and continuation lines', () => {
    const b = parseBlocks('- one\n  still one\n  - nested\n1. first\n2) second\n- [x] done\n- [ ] todo')
    expect(b).toMatchObject([
      { type: 'item', ordered: false, depth: 0, runs: [{ text: 'one\nstill one' }] },
      { type: 'item', depth: 1, runs: [{ text: 'nested' }] },
      { type: 'item', ordered: true, marker: '1.' },
      { type: 'item', ordered: true, marker: '2)' },
      { type: 'item', task: true, done: true, runs: [{ text: 'done' }] },
      { type: 'item', task: true, done: false },
    ])
  })

  test('fenced code, closed and still streaming', () => {
    expect(parseBlocks('```ts\nconst a = 1\n\nconst b = 2\n```\nafter')).toEqual([
      { type: 'code', lang: 'ts', text: 'const a = 1\n\nconst b = 2', open: false },
      { type: 'paragraph', runs: [{ text: 'after' }] },
    ])
    expect(parseBlocks('```\npartial')).toEqual([{ type: 'code', lang: '', text: 'partial', open: true }])
  })

  test('tables', () => {
    const b = parseBlocks('| a | b |\n|---|:-:|\n| 1 | x\\|y |\n\nnext')
    expect(b[0]).toEqual({ type: 'table', rows: [['a', 'b'], ['1', 'x|y']] })
    expect(b[1]?.type).toBe('paragraph')
  })

  test('a setext-looking dash line under text is not a rule', () => {
    expect(parseBlocks('text\n---').map((x) => x.type)).toEqual(['paragraph'])
  })
})
