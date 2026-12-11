import { useEffect, useRef, useState } from 'react'
import { A11y, AccessibleView } from 'app-ggtext'
import { View, type ViewProps } from 'nitro-ui-renderer'
import { linkNote, type LinkNote } from '../screens/link-line'
import { useApp } from '../store/context'
import { LEAD_CRITTER } from '../store/play'
import { useTheme } from '../theme'
import type { PlayTintName } from '../theme/tokens'
import type { CritterMood } from './dot-critter'
import { Glass } from './Button'
import { DotFace } from './DotFace'
import { Float } from './Motion'
import { Txt } from './Txt'

/** The pill's height; a screen that floats it above something leaves this much room. */
export const LINK_PILL = 32
const FACE = 20
/** A wait shorter than this never shows: most reconnects are over before anyone could read it. */
const SHOW_AFTER_MS = 700
/** How long "Connected" stays before the pill leaves. */
const CONNECTED_MS = 1600
/** The critter takes the link dot's meaning: amber while it tries, green once it's back, grey while there's nothing to reach. */
export const LINK_TINT: Readonly<Record<LinkNote['kind'], PlayTintName>> = { connecting: 'butter', reconnecting: 'butter', connected: 'sage', offline: 'grey', 'computer-offline': 'grey' }

/** What a pill says: a few words, and the critter that says them. */
export interface PillNote {
  text: string
  tint: PlayTintName
  mood: CritterMood
}

/** The app's pill: its own critter and a few words on glass, 32pt tall. It sits where it's put; NotePill floats it. */
export function StatusPill({ note }: { note: PillNote }) {
  const t = useTheme()
  return (
    <AccessibleView isElement label={note.text} layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, height: LINK_PILL, paddingLeft: t.space.sm, paddingRight: t.space.md }}>
      <Glass />
      <DotFace critter={{ ...LEAD_CRITTER, tint: note.tint }} size={FACE} mood={note.mood} live seed="link" />
      <Txt variant="meta" tone="text" fontWeight="medium" numberOfLines={1} layout={{ flexShrink: 1 }}>{note.text}</Txt>
    </AccessibleView>
  )
}

/**
 * The app's floating pill: its own critter and a few words on glass. It lies over the screen and moves
 * nothing. `layout` places it (it centres itself across that box); a line too long for the screen ends in an ellipsis.
 */
export function NotePill({ note, leaving = false, layout }: { note: PillNote; leaving?: boolean; layout: NonNullable<ViewProps['layout']> }) {
  const t = useTheme()
  return (
    <View layout={{ position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: t.space.gutter, ...layout }} isUserInteractionEnabled={false}>
      <Float leaving={leaving} layout={{ maxWidth: '100%' }}>
        <StatusPill note={note} />
      </Float>
    </View>
  )
}

/**
 * The link to your computer, as a small pill floating at the bottom: the app's own critter and a
 * word or two. It lies over the screen and moves nothing. Shown only while the link is not up, and
 * for a moment after it comes back. `layout` places it (it centres itself across that box).
 */
export function LinkPill({ layout }: { layout: NonNullable<ViewProps['layout']> }) {
  const t = useTheme()
  const link = useApp((s) => s.link)
  const linkedOnce = useApp((s) => s.linkedOnce)
  const [note, setNote] = useState<LinkNote | null>(null)
  const [leaving, setLeaving] = useState(false)
  const shown = useRef<LinkNote | null>(null)

  useEffect(() => {
    const put = (next: LinkNote | null) => {
      if (next && next.text !== shown.current?.text) A11y.announce(next.text)
      shown.current = next
      setNote(next)
    }
    const next = linkNote({ link, linkedOnce })
    if (!next) {
      put(null)
      setLeaving(false)
      return
    }
    if (next.kind !== 'connected') {
      setLeaving(false)
      if (shown.current) {
        put(next)
        return
      }
      const timer = setTimeout(() => put(next), SHOW_AFTER_MS)
      return () => clearTimeout(timer)
    }
    // Back up: say so only if the pill was there to be read.
    if (!shown.current) return
    put(next)
    const leave = setTimeout(() => setLeaving(true), CONNECTED_MS)
    const gone = setTimeout(() => {
      put(null)
      setLeaving(false)
    }, CONNECTED_MS + t.motion.mediumMs)
    return () => (clearTimeout(leave), clearTimeout(gone))
  }, [link, linkedOnce, t.motion.mediumMs])

  if (!note) return null
  return <NotePill note={{ text: note.text, tint: LINK_TINT[note.kind], mood: note.mood }} leaving={leaving} layout={layout} />
}
