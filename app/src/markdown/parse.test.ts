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

  test('ordered lists number on from their first item, past code under an item', () => {
    const b = parseBlocks('1. Install\n    ```sh\n    npm i\n    ```\n1. Build\n   ```sh\n   npm run build\n   ```\n1. Ship')
    expect(b.map((x) => (x.type === 'item' ? x.marker : x.type))).toEqual(['1.', 'code', '2.', 'code', '3.'])
    expect(b[1]).toEqual({ type: 'code', lang: 'sh', text: 'npm i', open: false, inItem: true })
    // A list after an outdented code block starts from its own number.
    const after = parseBlocks('1. One\n2. Two\n\n```\nx\n```\n\n3. Three\n3. Four\n\nText\n\n1. Again')
    expect(after.filter((x) => x.type === 'item').map((x) => (x.type === 'item' ? x.marker : ''))).toEqual(['1.', '2.', '3.', '4.', '1.'])
    const nested = parseBlocks('1. a\n   - b\n   1. c\n   1. d\n2. e')
    expect(nested.map((x) => (x.type === 'item' ? x.marker : ''))).toEqual(['1.', '-', '1.', '2.', '2.'])
  })

  test('an indented fence outside a list is not a fence', () => {
    expect(parseBlocks('text\n\n    ```\n    x')[1]?.type).toBe('paragraph')
  })

  test('images become blocks; inside items they are links', () => {
    const b = parseBlocks('Here it is ![the chart](out/chart.png) and after.\n\n![](data:image/png;base64,AAAA)\n\n- see ![shot](/tmp/a.png)')
    expect(b).toEqual([
      { type: 'paragraph', runs: [{ text: 'Here it is' }] },
      { type: 'image', alt: 'the chart', src: 'out/chart.png' },
      { type: 'paragraph', runs: [{ text: 'and after.' }] },
      { type: 'image', alt: '', src: 'data:image/png;base64,AAAA' },
      { type: 'item', ordered: false, marker: '-', depth: 0, runs: [{ text: 'see ' }, { text: 'shot', link: '/tmp/a.png' }] },
    ])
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

describe('math', () => {
  test('inline $…$ and \\(…\\) read as text, before emphasis can take their underscores', () => {
    expect(runsText(parseInline('so $a_1 + b_1$ holds'))).toBe('so a₁ + b₁ holds')
    expect(runsText(parseInline('and \\(x^2\\) too'))).toBe('and x² too')
  })

  test('escaped brackets around plain words stay brackets; a lone variable is still math', () => {
    expect(runsText(parseInline('status \\[WIP\\] and \\(see notes\\)'))).toBe('status [WIP] and (see notes)')
    expect(runsText(parseInline('let \\(x\\) be'))).toBe('let x be')
    expect(runsText(parseInline('the product \\(ab\\) and \\(n - k\\)'))).toBe('the product ab and n − k')
    expect(parseBlocks('\\[\nn - k\n\\]')).toEqual([{ type: 'math', tex: 'n - k', text: 'n − k' }])
    expect(parseBlocks('\\[Work in progress\\]')).toEqual([{ type: 'paragraph', runs: [{ text: '[Work in progress]' }] }])
  })

  test('prices are not math', () => {
    expect(parseInline('costs $5 and $10')).toEqual([{ text: 'costs $5 and $10' }])
  })

  test("TeX the phone can't read stays as written, as code", () => {
    expect(parseInline('see $\\weird{x}$')).toEqual([{ text: 'see ' }, { text: '$\\weird{x}$', code: true }])
  })

  test('$$…$$ and \\[…\\] on their own lines are formula blocks, across lines too', () => {
    expect(parseBlocks('$$E=mc^2$$')).toEqual([{ type: 'math', tex: 'E=mc^2', text: 'E = mc²' }])
    expect(parseBlocks('Before\n\n\\[\n\\frac{1}{2}\n\\]\n\nAfter')).toEqual([
      { type: 'paragraph', runs: [{ text: 'Before' }] },
      { type: 'math', tex: '\\frac{1}{2}', text: '1/2' },
      { type: 'paragraph', runs: [{ text: 'After' }] },
    ])
  })

  test('an unclosed $$ (still streaming) stays text', () => {
    expect(parseBlocks('$$\nx^2')[0]?.type).toBe('paragraph')
  })
})

describe('fence info', () => {
  test('a filename after the language labels the block; the fence still parses', () => {
    expect(parseBlocks('```ts title="app.ts"\nlet a = 1\n```')).toEqual([{ type: 'code', lang: 'ts', text: 'let a = 1', open: false, filename: 'app.ts' }])
    expect(parseBlocks('```py main.py\nprint(1)\n```')[0]).toMatchObject({ lang: 'py', filename: 'main.py' })
    expect(parseBlocks('```ts src/app.ts\nx\n```')[0]).toMatchObject({ filename: 'src/app.ts' })
    expect(parseBlocks('```make file=Makefile\nall:\n```')[0]).toMatchObject({ filename: 'Makefile' })
  })

  test('fence options are not filenames', () => {
    expect(parseBlocks('```js showLineNumbers\nx\n```')[0]).not.toHaveProperty('filename')
    expect(parseBlocks('```js {1,3}\nx\n```')[0]).not.toHaveProperty('filename')
    expect(parseBlocks('```js showLineNumbers\nx\n```')[0]).toMatchObject({ type: 'code', lang: 'js' })
  })
})

describe('prompt fences', () => {
  test("Ken's ```prompt stays a fence (the card), open until it closes", () => {
    expect(parseBlocks('```prompt\nAdd a test\n```')[0]).toMatchObject({ type: 'code', lang: 'prompt', text: 'Add a test', open: false })
    expect(parseBlocks('```prompt\nAdd a')[0]).toMatchObject({ lang: 'prompt', open: true })
  })
})

describe('mentions', () => {
  test('@name as a whole word is a mention', () => {
    expect(parseInline("Hi! I'm @Capitano. Ask **@Pip**")).toEqual([
      { text: "Hi! I'm " },
      { text: '@Capitano', mention: 'Capitano' },
      { text: '. Ask ' },
      { text: '@Pip', bold: true, mention: 'Pip' },
    ])
  })

  test('emails, packages, paths and code stay text', () => {
    for (const src of ['mail a@b.com', 'add @scope/pkg', 'see @foo.ts', '`@Pip`', '@Pip@x']) {
      expect(parseInline(src).some((r) => r.mention)).toBe(false)
    }
  })
})
