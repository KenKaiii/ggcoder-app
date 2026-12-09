import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'bun:test'
import { languageLabel, lineNumbers } from './code-language'

test('names a fence like the desktop', () => {
  expect(languageLabel('ts')).toBe('TypeScript')
  expect(languageLabel('ZSH')).toBe('Shell')
  expect(languageLabel('elixir')).toBe('elixir')
  expect(languageLabel('')).toBe('Text')
  expect(languageLabel(undefined)).toBe('Text')
})

test('line numbers share one width', () => {
  expect(lineNumbers(3)).toEqual(['1', '2', '3'])
  expect(lineNumbers(10)[0]).toBe(' 1')
  expect(lineNumbers(0)).toEqual([])
})

// Every name the desktop knows, read from its source when that checkout sits next to this one.
const desktop = join(homedir(), 'gg-projects/gg-framework-media/gg-app/src/CodeBlock.tsx')
test.skipIf(!existsSync(desktop))('knows every language the desktop names', () => {
  const block = /LANGUAGE_NAMES[^{]*\{([\s\S]*?)\n\};/.exec(readFileSync(desktop, 'utf8'))?.[1] ?? ''
  const pairs = [...block.matchAll(/^\s*(\w+):\s*"([^"]+)"/gm)]
  expect(pairs.length).toBeGreaterThan(40)
  for (const [, key, name] of pairs) expect(languageLabel(key!)).toBe(name!)
})
