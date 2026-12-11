import { View } from 'nitro-ui-renderer'
import { useNav } from '../navigation'
import { useApp } from '../store/context'
import { coderCritter, needsYou } from '../store/play'
import { useTheme } from '../theme'
import type { PlayChannelState, PlayRequest } from '../wire/protocol'
import { Glass } from '../ui/Button'
import { DotFace } from '../ui/DotFace'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/Page'
import { Tap } from '../ui/Tap'
import { TRAY_GAP, TRAY_MARK, TrayMark } from '../ui/TrayHead'
import { Txt } from '../ui/Txt'
import { useOpenRequest } from './open-request'

/** One waiting request, as the chat's Needs you strip draws it: the face in the mark column, the question, who asks and where. It's answered in its thread's question card. */
function RequestRow({ request, channel, from, onOpen }: { request: PlayRequest; channel: PlayChannelState; from: string; onOpen: () => void }) {
  const t = useTheme()
  const critter = request.project ? coderCritter(request.project, channel.lead.critter.tint) : channel.lead.critter
  const first = request.questions[0]?.question ?? 'A question'
  const more = request.questions.length - 1
  const where = request.project ? `Coder in #${channel.name}` : `Captain of #${channel.name}`
  return (
    <Tap
      onPress={onOpen}
      label={`${from}, ${where}: ${first}${more > 0 ? `, and ${more} more` : ''}`}
      hint="Opens it in its thread to answer"
      layout={{ flexDirection: 'row', alignItems: 'center', columnGap: TRAY_GAP, padding: t.space.md, minHeight: 68, overflow: 'hidden' }}
      style={{ cornerRadius: CARD }}
    >
      <Glass radius={CARD} />
      <TrayMark>
        <DotFace critter={critter} size={TRAY_MARK} mood="needs" live seed={request.askId} />
      </TrayMark>
      <View layout={{ flex: 1, gap: 2 }}>
        <Txt variant="body" tone="text" fontWeight="medium" numberOfLines={2}>{first}</Txt>
        <Txt variant="meta" tone="textMuted" numberOfLines={1}>{`${from}, ${where}${more > 0 ? `, ${more + 1} questions` : ''}`}</Txt>
      </View>
      <Icon name="chevronRight" size={16} tone="textMuted" />
    </Tap>
  )
}
const CARD = 22

/** Every question Play's captains and coders are waiting on; each opens in its thread's question card. */
export function NeedsYouSheet() {
  const t = useTheme()
  const nav = useNav()
  const play = useApp((s) => s.play)
  const openRequest = useOpenRequest()
  const open = needsYou(play)
  return (
    <Sheet title="NEEDS YOU">
      <View layout={{ paddingHorizontal: t.space.gutter, gap: t.space.sm }}>
        {open.length === 0 ? (
          <Txt variant="read" tone="textSecondary">Nothing is waiting on you. Questions from captains and coders show up here.</Txt>
        ) : (
          open.map(({ request, channel, from }) => (
            <RequestRow
              key={`${request.sessionId}:${request.askId}`}
              request={request}
              channel={channel}
              from={from}
              onOpen={() => {
                nav.goBack()
                openRequest(request)
              }}
            />
          ))
        )}
      </View>
    </Sheet>
  )
}
