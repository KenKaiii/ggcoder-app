import type { AppState } from '../store/app'
import type { GlyphStatus } from '../ui/Glyph'
import type { CritterMood } from '../ui/dot-critter'

/** The link to your computer, as a status mark and a line. */
export function linkLine(s: Pick<AppState, 'link' | 'linkReason'>): { status: GlyphStatus; text: string } {
  switch (s.link) {
    case 'online':
      return { status: 'ok', text: 'Connected' }
    case 'connecting':
      return { status: 'run', text: 'Connecting…' }
    case 'computer-offline':
      return { status: 'stop', text: 'Your computer is offline. GG Coder reconnects when it’s back.' }
    case 'offline':
      return { status: 'stop', text: 'No connection. Retrying…' }
    default:
      return { status: 'bad', text: s.linkReason ?? 'Not paired.' }
  }
}

export interface LinkNote {
  kind: 'connecting' | 'reconnecting' | 'offline' | 'computer-offline' | 'connected'
  /** A word or two for the pill. */
  text: string
  mood: CritterMood
}

/** What the link pill says for a link state; nothing when the pairing screen has the floor. */
export function linkNote(s: Pick<AppState, 'link' | 'linkedOnce'>): LinkNote | null {
  switch (s.link) {
    case 'online':
      return { kind: 'connected', text: 'Connected', mood: 'done' }
    case 'connecting':
      return s.linkedOnce ? { kind: 'reconnecting', text: 'Reconnecting…', mood: 'working' } : { kind: 'connecting', text: 'Connecting…', mood: 'working' }
    case 'computer-offline':
      return { kind: 'computer-offline', text: 'Computer offline', mood: 'asleep' }
    case 'offline':
      return { kind: 'offline', text: 'No connection', mood: 'failed' }
    default:
      return null
  }
}
