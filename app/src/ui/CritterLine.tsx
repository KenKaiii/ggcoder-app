import { useMemo } from 'react'
import { View } from 'nitro-ui-renderer'
import { dotLookFor, type CritterTone } from '../store/notice-copy'
import { useTheme } from '../theme'
import type { Palette } from '../theme/tokens'
import { DotFace } from './DotFace'
import { Breathe, Pulse } from './Motion'
import { Txt } from './Txt'

/** Text per tone, in the Studio's greys: brighter while the critters work, quiet once they're back (desktop CRITTER_TONE_COLOR). */
const TONE: Readonly<Record<CritterTone, keyof Palette>> = {
  working: 'textSecondary',
  done: 'textMuted',
  failed: 'textSecondary',
  stopped: 'textMuted',
}

/**
 * One transcript line led by a critter (desktop CritterLine): it breathes while the
 * critters work (the phone's stand-in for walking) and stands at rest; a failed one
 * tips over, faded. Shared by sub-agents, hooks, compaction, safety blocks and plans.
 */
export function CritterLine({ critter, tone, text }: { critter: string; tone: CritterTone; text: string }) {
  const t = useTheme()
  const look = useMemo(() => dotLookFor(critter), [critter])
  const working = tone === 'working'
  const ink = TONE[tone]
  const face = <DotFace critter={look} size={16} mood={working ? 'working' : tone === 'failed' ? 'failed' : 'idle'} />
  const line = (tone2: keyof Palette) => <Txt variant="body" tone={tone2} fontWeight="medium">{text}</Txt>
  return (
    <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'flex-start' }}>
      <View layout={{ paddingTop: 2, width: 16, height: 16 }} style={{ opacity: tone === 'failed' ? 0.42 : working ? 1 : 0.62 }}>
        {working ? <Breathe active>{face}</Breathe> : tone === 'failed' ? <TippedOver>{face}</TippedOver> : face}
      </View>
      <View layout={{ flex: 1 }}>{working ? <Pulse active base={line(ink)} over={line('text')} /> : line(ink)}</View>
    </View>
  )
}

/** A failed critter lies on its side. */
function TippedOver({ children }: { children: React.ReactNode }) {
  return <View layout={{ width: 16, height: 16 }} style={{ rotate: 90 }}>{children}</View>
}
