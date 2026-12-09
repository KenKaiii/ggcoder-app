import type { ReactNode } from 'react'
import { Text, View } from 'nitro-ui-renderer'
import { AccessibleView } from 'app-ggtext'
import { useTheme } from '../../theme'
import { Glyph, type GlyphStatus } from '../../ui/Glyph'
import { Icon } from '../../ui/Icon'
import type { IconName } from '../../ui/icons'
import { Tap } from '../../ui/Tap'
import { Txt } from '../../ui/Txt'

const PAD = 12

/** A hairline across the card, edge to edge. */
const Rule = () => {
  const t = useTheme()
  return <View layout={{ height: 1 }} style={{ background: t.c.hairline }} />
}

/** A link in a card's head or a folded line: the reading face, with a 44pt hit around it. */
function CardLink({ label, spoken, onPress, mono }: { label: string; spoken?: string; onPress: () => void; mono?: boolean }) {
  const t = useTheme()
  return (
    <Tap onPress={onPress} role="link" label={spoken ?? label} layout={{ justifyContent: 'center', marginVertical: -12, paddingHorizontal: 4, flexShrink: 0 }}>
      {mono ? <Text font={t.mono} fontSize={12} lineHeight={16} color={t.c.textSecondary}>{label}</Text> : <Txt variant="meta" tone="textSecondary" fontWeight="medium">{label}</Txt>}
    </Tap>
  )
}

export interface ChatCardProps {
  /** What VoiceOver calls the card. */
  label: string
  head: { icon: IconName; ref: string; sub?: string | undefined; link?: { label: string; spoken?: string; onPress: () => void } | undefined }
  title?: string | undefined
  /** "**State** · detail" on the left; small keys on the right. */
  foot?: { state: string; detail?: string | undefined; icon?: IconName; tone?: 'error'; actions?: ReactNode } | undefined
  children?: ReactNode
}

/**
 * A chat card (desktop .chat-card): a wash with a hairline ring, a Cascadia head
 * (icon, ref, what it's about, a link), the title or body, then a foot with the state and the keys.
 */
export function ChatCard({ label, head, title, foot, children }: ChatCardProps) {
  const t = useTheme()
  return (
    <AccessibleView label={label} layout={{ marginVertical: t.space.xs }}>
      <View layout={{ borderWidth: 1, overflow: 'hidden' }} style={{ background: t.c.wash, borderColor: t.c.hairline, cornerRadius: t.radius.panel }}>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, minHeight: 36, paddingHorizontal: PAD, paddingVertical: t.space.sm }}>
          <Icon name={head.icon} size={14} tone="textSecondary" />
          <Text font={t.mono} fontSize={12} lineHeight={16} color={t.c.textSecondary} numberOfLines={1}>{head.ref}</Text>
          <Text font={t.mono} fontSize={12} lineHeight={16} color={t.c.textMuted} numberOfLines={1} layout={{ flex: 1 }}>{head.sub ?? ''}</Text>
          {head.link && <CardLink label={head.link.label} {...(head.link.spoken ? { spoken: head.link.spoken } : {})} onPress={head.link.onPress} />}
        </View>
        <Rule />
        {title ? <Txt variant="body" tone="text" fontWeight="medium" lineHeight={20} layout={{ paddingHorizontal: PAD, paddingTop: 10, paddingBottom: t.space.sm }}>{title}</Txt> : null}
        {children ? <View layout={{ paddingHorizontal: PAD, paddingVertical: 10, gap: t.space.sm }}>{children}</View> : null}
        {foot && (
          <>
            <Rule />
            <View layout={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: t.space.sm, paddingLeft: PAD, paddingRight: t.space.sm, minHeight: 44 }}>
              <View layout={{ flexDirection: 'row', alignItems: 'center', gap: foot.icon ? 6 : 0, flexShrink: 1, paddingVertical: t.space.sm }}>
                {foot.icon ? <Icon name={foot.icon} size={14} tone="textSecondary" /> : null}
                <Txt variant="meta" tone={foot.tone ?? 'textSecondary'} fontWeight="semibold">{foot.state}</Txt>
                {/* ui-design: keep middot-join — the desktop's chat-card foot, "<b>State</b> · detail" (PrCard, ProofCard) */}
                {foot.detail ? <Txt variant="meta" tone="textMuted" layout={{ flexShrink: 1 }}>{` · ${foot.detail}`}</Txt> : null}
              </View>
              {foot.actions ? <View layout={{ flexDirection: 'row', gap: t.space.sm, marginLeft: 'auto' }}>{foot.actions}</View> : null}
            </View>
          </>
        )}
      </View>
    </AccessibleView>
  )
}

/** A resolved card, folded to one status line (desktop .chat-card-line): its glyph, the word, its ref and title. */
export function ChatCardLine({ status, word, label, onRef, refSpoken, title }: { status: GlyphStatus; word: string; label: string; onRef?: () => void; refSpoken?: string; title?: string | undefined }) {
  const t = useTheme()
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, minHeight: 44 }}>
      <Glyph status={status} />
      <Txt variant="body" tone="textSecondary">{word}</Txt>
      {onRef ? <CardLink label={label} {...(refSpoken ? { spoken: refSpoken } : {})} onPress={onRef} mono /> : <Text font={t.mono} fontSize={12} lineHeight={16} color={t.c.textDim}>{label}</Text>}
      {title ? <Txt variant="body" tone="textMuted" numberOfLines={1} layout={{ flex: 1 }}>{title}</Txt> : null}
    </View>
  )
}
