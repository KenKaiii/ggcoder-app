
import { Image, View } from 'nitro-ui-renderer'
import { useTheme } from '../theme'
import { icons } from './icons'
import { Breathe } from './Motion'
import { Txt } from './Txt'

export type GlyphStatus = 'run' | 'ask' | 'bad' | 'stop' | 'ok' | 'idle'

export const STATUS_WORD: Record<GlyphStatus, string> = {
  run: 'Working',
  ask: 'Needs you',
  bad: 'Failed',
  stop: 'Stopped',
  ok: 'Done',
  idle: 'Idle',
}

/** The working mark: a ring of dashes turning, its head warm (desktop StatusGlyph). */
/** The working mark breathes in and out; it doesn't spin. */
function Ring({ size }: { size: number }) {
  const t = useTheme()
  return (
    <Breathe active>
      <View layout={{ width: size, height: size }}>
        <Image image={icons.ring} layout={{ position: 'absolute', width: size, height: size }} style={{ tintColor: t.c.text }} />
        <Image image={icons.ringHead} layout={{ position: 'absolute', width: size, height: size }} style={{ tintColor: t.c.heat }} />
      </View>
    </Breathe>
  )
}

/** One Cascadia column in front of every session and row. */
export function Glyph({ status, size = 16 }: { status: GlyphStatus; size?: number }) {
  const t = useTheme()
  const box = { width: size, height: size, alignItems: 'center' as const, justifyContent: 'center' as const }
  if (status === 'run') return <View layout={box}><Ring size={size} /></View>
  const char = status === 'ask' ? '?' : status === 'ok' ? '✓' : status === 'bad' || status === 'stop' ? '×' : ''
  const color = status === 'ask' ? t.c.heat : status === 'ok' ? t.c.textSecondary : t.c.textDim
  return (
    <View layout={box}>
      <Txt mono variant="body" color={color} lineHeight={size}>{char}</Txt>
    </View>
  )
}
