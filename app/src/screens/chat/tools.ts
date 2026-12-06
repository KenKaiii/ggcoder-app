// One line per tool call, in the desktop's words (gg-app/src/tool-format.ts, simplified).

const short = (s: unknown, n = 60): string => {
  const text = typeof s === 'string' ? s : ''
  const one = text.replace(/\s+/g, ' ').trim()
  return one.length > n ? `${one.slice(0, n - 1)}…` : one
}

const file = (p: unknown): string => {
  const s = typeof p === 'string' ? p : ''
  const parts = s.split('/')
  return parts.length > 2 ? `…/${parts.slice(-2).join('/')}` : s
}

export function toolSummary(name: string, args: Record<string, unknown>): string {
  switch (name) {
    case 'bash':
      return `Ran ${short(args.command)}`
    case 'read':
      return `Read ${file(args.file_path ?? args.path)}`
    case 'write':
      return `Wrote ${file(args.file_path ?? args.path)}`
    case 'edit':
    case 'multi_edit':
      return `Edited ${file(args.file_path ?? args.path)}`
    case 'grep':
      return `Searched for ${short(args.pattern, 40)}`
    case 'find':
    case 'glob':
      return `Found files matching ${short(args.pattern ?? args.glob, 40)}`
    case 'ls':
      return `Listed ${file(args.path) || 'the folder'}`
    case 'web_search':
      return `Searched the web for ${short(args.query, 40)}`
    case 'web_fetch':
      return `Read ${short(args.url, 50)}`
    case 'subagent':
      return `Asked ${short(args.agent, 20) || 'a helper'} to ${short(args.task, 40)}`
    case 'ask_user':
      return 'Asked you a question'
    case 'enter_plan':
      return 'Started planning'
    case 'exit_plan':
      return 'Handed in the plan'
    case 'generate_image':
      return `Generated an image`
    case 'browser':
      return 'Tested the page in a browser'
    case 'tasks':
      return 'Updated the task list'
    default:
      return name.replace(/^mcp__[^_]+__/, '').replace(/_/g, ' ')
  }
}
