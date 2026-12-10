// An empty thread's page: when it shows, and what it says to do next.
import type { WorkspaceMode } from '../../wire/protocol'
import { CHAT_PHRASES, HERO_PHRASES } from '../../ascii/hero'

interface EmptyView {
  items: readonly unknown[]
  running: boolean
  kenRunning: boolean
}

/**
 * Only a thread that has opened, settled and truly has nothing in it: never while it's still loading
 * (its rows arrive with the end of opening), never over an error, and gone the moment anything starts.
 */
export function showsEmpty(settled: boolean, s: { error: string | null; view: EmptyView } | undefined): boolean {
  return settled && !!s && !s.error && s.view.items.length === 0 && !s.view.running && !s.view.kenRunning
}

export const emptyPhrases = (mode: WorkspaceMode): readonly string[] => (mode === 'chat' ? CHAT_PHRASES : HERO_PHRASES)

/** One line on what to do next, naming who you're talking to and where. */
export function emptyHint(at: { mode: WorkspaceMode; project: string; captain?: { name: string; channel: string }; coder?: string }): string {
  if (at.captain) return `A fresh start in #${at.captain.channel}. Tell ${at.captain.name} what you'd like done.`
  if (at.coder) return `A fresh start in ${at.coder}. Say what to build below.`
  if (at.mode === 'chat') return 'A new chat. Ask anything below.'
  return at.project ? `A new session in ${at.project}. Say what to build below.` : 'A new session. Say what to build below.'
}

/** A phrase as words to read out: "LET'S SHIP SOMETHING" is "Let's ship something". */
export const spokenPhrase = (phrase: string): string => phrase.charAt(0) + phrase.slice(1).toLowerCase()
