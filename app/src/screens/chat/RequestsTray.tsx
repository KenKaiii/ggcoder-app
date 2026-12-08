import { useState } from 'react'
import { View } from 'nitro-ui-renderer'
import { useNav } from '../../navigation'
import { useApp, useStore } from '../../store/context'
import { coderCritter, folderName, quickAnswers, requestsFor, type PlayTrayPlace } from '../../store/play'
import { useTheme } from '../../theme'
import type { PlayRequest } from '../../wire/protocol'
import { Button } from '../../ui/Button'
import { DotFace } from '../../ui/DotFace'
import { Glyph } from '../../ui/Glyph'
import { Icon } from '../../ui/Icon'
import { Tap } from '../../ui/Tap'
import { Txt } from '../../ui/Txt'

/** Rows the tray shows before pointing at the Needs you sheet: the composer keeps its room. */
const TRAY_ROWS = 3

/** The thread's to-dos above the composer (desktop PlayRequestsTray): who asks, and one-tap answers. */
export function RequestsTray({ place, sessionId }: { place: PlayTrayPlace | null; sessionId: string | null }) {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const play = useApp((s) => s.play)
  const [open, setOpen] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const requests = requestsFor(play?.requests ?? [], place)
  if (requests.length === 0) return null

  const answer = (request: PlayRequest, questionId: string, value: string) => {
    setBusy(request.askId)
    setError(null)
    store
      .answerRequest(request, { [questionId]: value })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(null))
  }
  // See it where it was asked: another thread opens; this thread's own goes to the sheet.
  const view = (request: PlayRequest) => {
    const channel = play?.channels.find((c) => c.id === request.channelId)
    if (!channel || request.sessionId === sessionId) nav.push('NeedsYou')
    else if (request.project && request.sessionPath) void store.openCoder(channel, { project: request.project, sessionPath: request.sessionPath })
    else void store.openCaptain(channel)
  }
  const count = `${requests.length} request${requests.length === 1 ? '' : 's'}`
  const more = requests.length - TRAY_ROWS

  return (
    <View layout={{ marginHorizontal: t.space.gutter, marginBottom: t.space.sm, borderWidth: 1 }} style={{ background: t.c.panel, cornerRadius: t.radius.panel, borderColor: t.c.border }}>
      <Tap
        onPress={() => setOpen((o) => !o)}
        label={`Needs you, ${count}`}
        expanded={open}
        layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, paddingHorizontal: t.space.md, minHeight: t.space.row }}
      >
        <Glyph status="ask" />
        <Txt variant="meta" tone="bright" fontWeight="semibold">Needs you</Txt>
        <Txt variant="caption" tone="textDim" layout={{ flex: 1 }}>{count}</Txt>
        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={16} tone="textDim" />
      </Tap>
      {open && (
        <View layout={{ paddingHorizontal: t.space.md, paddingBottom: t.space.md, gap: t.space.md }}>
          {requests.slice(0, TRAY_ROWS).map((request) => {
            const channel = play?.channels.find((c) => c.id === request.channelId)
            // Who asked: the channel's captain, or the coder of one of its projects.
            const who = request.project ? folderName(request.project) : (channel?.lead.name ?? 'The captain')
            const critter = request.project ? coderCritter(request.project) : channel?.lead.critter
            const first = request.questions[0]
            const quick = first && request.questions.length === 1 ? quickAnswers(first) : null
            const sending = busy === request.askId
            return (
              <View key={`${request.sessionId}:${request.askId}`} layout={{ gap: t.space.sm }}>
                <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'flex-start' }}>
                  {critter && <DotFace critter={critter} size={24} mood="needs" />}
                  <View layout={{ flex: 1 }}>
                    <Txt variant="body" tone="text" numberOfLines={3}>{first?.question ?? 'A question'}</Txt>
                    <Txt variant="caption" color={critter ? t.play.tint[critter.tint] : t.c.textDim} numberOfLines={1}>{who}</Txt>
                  </View>
                </View>
                <View layout={{ flexDirection: 'row', gap: t.space.sm, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  <Button label="View" kind="text" onPress={() => view(request)} hint={`Shows ${who}'s question where it was asked`} layout={{ minHeight: t.space.row }} />
                  {quick &&
                    first &&
                    quick.map((q) => (
                      <Button
                        key={q.value}
                        label={q.label}
                        kind={q.primary ? 'primary' : 'plain'}
                        busy={sending && q.primary}
                        disabled={sending}
                        onPress={() => answer(request, first.id, q.value)}
                        layout={{ minHeight: t.space.row }}
                      />
                    ))}
                </View>
              </View>
            )
          })}
          {more > 0 && (
            <Tap onPress={() => nav.push('NeedsYou')} label={`${more} more in Needs you`} layout={{ minHeight: t.space.row, justifyContent: 'center' }}>
              <Txt variant="meta" tone="textSecondary">{`${more} more in Needs you`}</Txt>
            </Tap>
          )}
          {error && <Txt variant="caption" tone="error">{`Couldn't answer: ${error}`}</Txt>}
        </View>
      )}
    </View>
  )
}
