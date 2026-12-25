import { View } from 'nitro-ui-renderer'
import { RichTextView } from 'app-ggtext'
import { READ_LEADING } from '../../markdown/prose'
import { useTheme } from '../../theme'
import { over, space } from '../../theme/tokens'
import { toTextRuns } from '../../ui/runs'
import { Txt } from '../../ui/Txt'
import { usePlaySkin } from './play-skin'

export const BUBBLE_INSET = { paddingHorizontal: 14, paddingVertical: 10 } as const
export const OUTGOING = { alignItems: 'flex-end', gap: space.xs, paddingLeft: '15%' } as const

interface MessageBubbleProps {
  text: string
  reply?: readonly { question: string; answer: string }[] | null
  emphasized?: boolean
  ringed?: boolean
}

export function MessageBubble({ text, reply, emphasized, ringed }: MessageBubbleProps) {
  const t = useTheme()
  const skin = usePlaySkin()
  const fill = skin ? t.play.tint[skin.tint] : over(t.c.wash, t.c.panel)
  const ink = skin ? t.play.onTint : t.c.text
  const words = (value: string, bold = false) => (
    <RichTextView runs={toTextRuns([{ text: value, bold }])} fontSize={t.type.read} lineHeightMultiple={READ_LEADING} color={ink} codeBackground="rgba(0,0,0,0)" monoFont={t.mono} />
  )
  return (
    <View
      layout={{ maxWidth: '100%', ...BUBBLE_INSET, gap: t.space.md, ...(ringed ? { borderWidth: 1 } : {}) }}
      style={{ background: fill, cornerRadius: t.radius.bubble, ...(ringed ? { borderColor: t.c.border } : {}) }}
    >
      {reply ? reply.map(({ question, answer }, i) => (
        <View key={i} layout={{ gap: t.space.xs }}>
          <Txt variant="meta" color={ink}>{question}</Txt>
          {words(answer, true)}
        </View>
      )) : words(text, emphasized)}
    </View>
  )
}
