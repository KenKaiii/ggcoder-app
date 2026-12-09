import { describe, expect, test } from 'bun:test'
import { closeOpenMarks, displayStreamingMarkdown, holdBackPendingHeading, holdBackPendingMarker, holdBackPendingTable, INCOMPLETE_LINK } from './streaming-markdown'
import { parseInline } from './parse'

describe('displayStreamingMarkdown', () => {
  test.each([
    ['an opening bold run', '**He', '**He**'],
    ['inline code mid-word', 'reading `mani', 'reading `mani`'],
    ['italics', '_blocking pa', '_blocking pa_'],
    ['strikethrough', '~~old', '~~old~~'],
    ['a link without its address', 'see [the loa', `see [the loa](${INCOMPLETE_LINK})`],
    ['a link with half an address', 'see [docs](https://exa', `see [docs](${INCOMPLETE_LINK})`],
    ['bold inside the last paragraph only', 'Done.\n\nThe **fix is', 'Done.\n\nThe **fix is**'],
    ['italic inside bold', '**bold and *both', '**bold and *both***'],
  ])('closes %s so it renders formatted, not as raw syntax', (_, partial, shown) => {
    expect(displayStreamingMarkdown(partial)).toBe(shown)
  })

  test.each([
    ['finished text', "**Here's the fix.** Run `pnpm test`."],
    ['a code block', '```ts\nconst a = **b'],
    ['multiplication', '3 * 4 = 12'],
    ['prices', 'It costs $5 and $6.'],
    ['a snake_case name', 'set max_tokens'],
    ['brackets in prose', 'the [WIP] branch'],
    ['a list bullet', 'Intro:\n* first'],
  ])('leaves %s alone', (_, text) => {
    expect(displayStreamingMarkdown(text)).toBe(text)
  })

  test('a marker with nothing after it yet is held back, not closed on nothing', () => {
    expect(closeOpenMarks('Text **')).toBe('Text')
    expect(closeOpenMarks('Run `').trimEnd()).toBe('Run')
    expect(closeOpenMarks('see [').trimEnd()).toBe('see')
  })

  test('closers go before trailing space, so italics still close', () => {
    expect(closeOpenMarks('*one two ')).toBe('*one two* ')
    expect(parseInline(closeOpenMarks('a *one two ')).some((r) => r.italic)).toBe(true)
  })

  test('the closed tail parses as the formatting it will become', () => {
    expect(parseInline(displayStreamingMarkdown('a **bol'))).toEqual([{ text: 'a ' }, { text: 'bol', bold: true }])
    expect(parseInline(displayStreamingMarkdown('see [do')).at(-1)).toEqual({ text: 'do', link: INCOMPLETE_LINK })
  })
})

describe('holdBackPendingMarker', () => {
  test.each([
    ['a list dash', 'Three changes fix it:\n-', 'Three changes fix it:'],
    ['a dash and its space', 'Three changes fix it:\n- ', 'Three changes fix it:'],
    ['a numbered item', 'What changed:\n1.', 'What changed:'],
    ['a heading\'s hashes', 'Intro\n\n##', 'Intro\n'],
  ])('holds back %s until its text arrives', (_, partial, shown) => {
    expect(holdBackPendingMarker(partial)).toBe(shown)
  })

  test.each([
    ['a list item with text', 'Fix it:\n- **Cache'],
    ['a dash inside a sentence', 'a - b'],
    ['a dash inside a code block', '```sh\nx\n-'],
  ])('shows %s', (_, text) => {
    expect(holdBackPendingMarker(text)).toBe(text)
  })
})

describe('holdBackPendingHeading', () => {
  test('holds a title-like line until the next line shows it is a heading', () => {
    expect(holdBackPendingHeading('Done.\n\nSummary')).toBe('Done.\n')
    expect(holdBackPendingHeading('Done.\n\nSummary\n')).toBe('Done.\n')
    const settled = 'Done.\n\nSummary\n---\nCold'
    expect(holdBackPendingHeading(settled)).toBe(settled)
  })

  test.each([
    ['a sentence being typed', "Got it — here's what"],
    ['a finished sentence', 'Done.\n\nThe loader is fixed.'],
    ['a line that ends with a colon', 'Done.\n\nWhat changed:'],
    ['the second line of a paragraph', 'Line one\nline two'],
    ['a list item', '- item'],
  ])('never holds %s', (_, text) => {
    expect(holdBackPendingHeading(text)).toBe(text)
  })
})

describe('holdBackPendingTable', () => {
  const intro = 'Intro'
  const header = '| Path | Before | After |'

  test('holds a table header back until its delimiter row arrives', () => {
    expect(holdBackPendingTable(`${intro}\n\n${header}`)).toBe(intro)
    expect(holdBackPendingTable(`${intro}\n\n${header}\n`)).toBe(intro)
    expect(holdBackPendingTable(`${intro}\n\n| Pa`)).toBe(intro)
  })

  test('keeps waiting while the delimiter row is still being typed', () => {
    expect(holdBackPendingTable(`${intro}\n\n${header}\n|---|--`)).toBe(intro)
  })

  test('shows the table once the delimiter covers every column, and as rows grow', () => {
    const table = `${intro}\n\n${header}\n|---|---|---|`
    expect(holdBackPendingTable(table)).toBe(table)
    const growing = `${table}\n| Cold start | 820 ms`
    expect(holdBackPendingTable(growing)).toBe(growing)
  })

  test('never holds back prose or code that merely contains a pipe', () => {
    for (const text of ['Use a || b to default.', 'Pipe a | b here', '```sh\nls | grep x']) {
      expect(holdBackPendingTable(text)).toBe(text)
    }
  })
})
