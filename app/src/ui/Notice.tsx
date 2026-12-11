import { View } from 'nitro-ui-renderer'
import { useTheme } from '../theme'
import { Glyph, type GlyphStatus } from './Glyph'
import { Txt } from './Txt'

/** A status line: the glyph column, then words. */
export function Notice({ status, text, tone }: { status: GlyphStatus; text: string; tone?: 'text' | 'textMuted' | 'error' }) {
  const t = useTheme()
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'flex-start', gap: t.space.sm }}>
      <View layout={{ paddingTop: 3 }}>
        <Glyph status={status} />
      </View>
      <Txt variant="meta" tone={tone ?? 'textMuted'} layout={{ flexShrink: 1 }}>{text}</Txt>
    </View>
  )
}
