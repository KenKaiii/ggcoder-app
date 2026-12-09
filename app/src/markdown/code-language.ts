// The code header's language tag (desktop gg-app/src/CodeBlock.tsx LANGUAGE_NAMES, languageLabel).

const LANGUAGE_NAMES: Readonly<Record<string, string>> = {
  bash: 'Shell',
  sh: 'Shell',
  shell: 'Shell',
  zsh: 'Shell',
  console: 'Shell',
  c: 'C',
  cpp: 'C++',
  cs: 'C#',
  csharp: 'C#',
  css: 'CSS',
  csv: 'CSV',
  diff: 'Diff',
  patch: 'Diff',
  dockerfile: 'Dockerfile',
  go: 'Go',
  chart: 'Chart',
  html: 'HTML',
  htm: 'HTML',
  java: 'Java',
  js: 'JavaScript',
  javascript: 'JavaScript',
  jsx: 'JSX',
  json: 'JSON',
  kotlin: 'Kotlin',
  latex: 'LaTeX',
  tex: 'LaTeX',
  lua: 'Lua',
  md: 'Markdown',
  markdown: 'Markdown',
  mermaid: 'Mermaid',
  php: 'PHP',
  py: 'Python',
  python: 'Python',
  rb: 'Ruby',
  ruby: 'Ruby',
  rs: 'Rust',
  rust: 'Rust',
  scss: 'SCSS',
  sql: 'SQL',
  swift: 'Swift',
  toml: 'TOML',
  ts: 'TypeScript',
  typescript: 'TypeScript',
  tsx: 'TSX',
  xml: 'XML',
  yaml: 'YAML',
  yml: 'YAML',
}

/** The header's language tag: a known name, else the fence's own word, else Text. */
export function languageLabel(language: string | null | undefined): string {
  if (!language) return 'Text'
  return LANGUAGE_NAMES[language.toLowerCase()] ?? language
}

/** Line numbers padded to one width, so a monospace column reads right-aligned. */
export function lineNumbers(count: number): string[] {
  const width = String(Math.max(1, count)).length
  return Array.from({ length: count }, (_, i) => String(i + 1).padStart(width))
}
