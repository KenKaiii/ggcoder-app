// A Play channel for tests, with any field overridden.
import type { PlayChannelState } from '../wire/protocol'

export function channel(over: Partial<PlayChannelState> = {}): PlayChannelState {
  return {
    id: 'web',
    name: 'web',
    lead: { name: 'Pip', critter: { body: 'round', ears: 'cat', eyes: 'big', tint: 'sky' } },
    folders: ['/p/app', '/p/site'],
    about: {},
    watch: { ci: true, pr: true },
    projectWatch: {},
    allowSteps: [],
    leadSessionPath: '/s/lead.jsonl',
    createdAt: '2026-01-01',
    dir: '/h/.gg/play/channels/web',
    status: 'idle',
    reading: [],
    coders: [],
    ...over,
  }
}
