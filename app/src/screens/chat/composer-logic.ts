// The composer's pure parts.

/** "claude-opus-4-6" → "Opus 4.6"; other ids are shortened as they are. */
export function modelLabel(model: string | undefined): string {
  if (!model) return 'Model'
  const id = model.split('/').pop() ?? model
  const claude = /^claude-(opus|sonnet|haiku)-(\d+)-(\d+)/.exec(id)
  if (claude) return `${claude[1]![0]!.toUpperCase()}${claude[1]!.slice(1)} ${claude[2]}.${claude[3]}`
  return id.length > 22 ? `${id.slice(0, 21)}…` : id
}

/** The token being typed at the end of the box: `@path`, `/command` or `!shell`. */
export function trigger(text: string): { kind: '@' | '/' | '!'; query: string; start: number } | null {
  const at = /(^|\s)@([^\s@]*)$/.exec(text)
  if (at) return { kind: '@', query: at[2]!, start: text.length - at[2]!.length - 1 }
  const slash = /^\/([\w:-]*)$/.exec(text)
  if (slash) return { kind: '/', query: slash[1]!, start: 0 }
  const bang = /^!(.*)$/.exec(text)
  if (bang && !bang[1]!.includes('\n')) return { kind: '!', query: bang[1]!, start: 0 }
  return null
}

