import { View } from 'nitro-ui-renderer'
import { useTheme } from '../theme'
import { Tap, type Layout } from './Tap'
import { Txt } from './Txt'

/** A quiet underlined link (desktop .code-expand): "Show all N lines", "Show full output". The hit stays 44pt. */
export function QuietLink({ label, onPress, layout }: { label: string; onPress: () => void; layout?: Layout }) {
  const t = useTheme()
  return (
    <Tap onPress={onPress} label={label} layout={{ alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44, ...layout }}>
      <View layout={{ gap: 2 }}>
        <Txt variant="meta" tone="textSecondary">{label}</Txt>
        <View layout={{ height: 1 }} style={{ background: t.c.border }} />
      </View>
    </Tap>
  )
}
