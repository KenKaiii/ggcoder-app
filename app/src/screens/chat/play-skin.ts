// Play's skin (gg-app/src/play-skin.ts): kept apart from rows.tsx so Markdown can read it too.
import { createContext, useContext } from 'react'
import type { PlayTintName } from '../../theme/tokens'
import type { PlayCritter } from '../../wire/protocol'

/** Who a Play message is from: the face and name its row wears. */
export interface PlayFace {
  name: string
  critter: PlayCritter
}

/** Set while the chat shows a Play thread: your bubbles take its agent's tint, and its replies its face. */
export interface PlaySkin {
  /** The tint of the agent this thread talks to: your bubbles take it. */
  tint: PlayTintName
  agent: PlayFace
  /** Every face in the room by name, for messages delivered from someone else. */
  faces: Readonly<Record<string, PlayCritter>>
  /** A channel (the captain's thread), not a coder's. */
  channel: boolean
  /** Open the coder session a reply came from (its Open work link). */
  onOpenCoder?: (project: string, sessionPath: string) => void
}

export const PlaySkinContext = createContext<PlaySkin | null>(null)
export const usePlaySkin = () => useContext(PlaySkinContext)

const faceKey = (name: string): string => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/** The face of an agent in this Play thread by name, ignoring case and spacing (desktop Markdown playFace). */
export function playFace(skin: PlaySkin, name: string): PlayFace | null {
  const key = faceKey(name)
  if (!key) return null
  if (faceKey(skin.agent.name) === key) return skin.agent
  for (const [face, critter] of Object.entries(skin.faces)) {
    if (faceKey(face) === key) return { name: face, critter }
  }
  return null
}
