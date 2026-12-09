import { useState } from 'react'
import { ScrollView, ScrollViewContent, View } from 'nitro-ui-renderer'
import { useNav } from '../navigation'
import { useApp, useStore } from '../store/context'
import { coderCritter, needsYou } from '../store/play'
import type { AskAnswers } from '../store/types'
import { useTheme } from '../theme'
import type { PlayChannelState, PlayRequest } from '../wire/protocol'
import { Button } from '../ui/Button'
import { DotFace } from '../ui/DotFace'
import { Txt } from '../ui/Txt'
import { QuestionOptions } from './chat/Ask'
import { Heading } from './play/parts'

/** One open request: who asks, in which channel, and its questions. It's sent once every question has an answer. */
function RequestCard({ request, channel, from }: { request: PlayRequest; channel: PlayChannelState; from: string }) {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const [answers, setAnswers] = useState<AskAnswers>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const critter = request.project ? coderCritter(request.project, channel.lead.critter.tint) : channel.lead.critter

  const answer = (qid: string, a: string | string[]) => {
    const next = { ...answers, [qid]: a }
    setAnswers(next)
    if (!request.questions.every((q) => next[q.id] !== undefined)) return
    setBusy(true)
    setError(null)
    // Once it lands, the request leaves Play's state and this card goes with it.
    store.answerRequest(request, next).catch((err: unknown) => {
      setError(err instanceof Error ? err.message : String(err))
      setAnswers({})
      setBusy(false)
    })
  }

  // See it where it was asked: the captain's thread, or the coder's.
  const open = () => {
    nav.goBack()
    if (request.project && request.sessionPath) void store.openCoder(channel, { project: request.project, sessionPath: request.sessionPath })
    else void store.openCaptain(channel)
  }

  return (
    <View layout={{ padding: t.space.md, gap: t.space.md }} style={{ background: t.c.panel, cornerRadius: t.radius.panel }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
        <DotFace critter={critter} size={28} mood="needs" />
        <View layout={{ flex: 1 }}>
          <Txt variant="body" color={t.play.tint[critter.tint]} fontWeight="semibold" numberOfLines={1}>{from}</Txt>
          <Txt variant="caption" tone="textDim" numberOfLines={1}>{request.project ? `Coder in #${channel.name}` : `Captain of #${channel.name}`}</Txt>
        </View>
        <Button label="Open" kind="text" onPress={open} hint="Shows the question in its thread" />
      </View>
      {request.questions.map((q) => (
        <QuestionOptions key={q.id} q={q} answer={answers[q.id]} locked={busy || answers[q.id] !== undefined} onAnswer={(a) => answer(q.id, a)} />
      ))}
      {busy && <Txt variant="caption" tone="textDim">Sending your answer…</Txt>}
      {error && <Txt variant="caption" tone="error">{error}</Txt>}
    </View>
  )
}

/** Every question Play's captains and coders are waiting on, answered here. */
export function NeedsYouSheet() {
  const t = useTheme()
  const play = useApp((s) => s.play)
  const open = needsYou(play)
  return (
    <View layout={{ flex: 1 }} style={{ background: t.c.raised }}>
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent layout={{ padding: t.space.gutter, paddingTop: t.space.xl, gap: t.space.md }}>
          <Heading>Needs you</Heading>
          {open.length === 0 ? (
            <Txt variant="meta" tone="textDim">Nothing is waiting on you. Questions from captains and coders show up here.</Txt>
          ) : (
            open.map(({ request, channel, from }) => <RequestCard key={`${request.sessionId}:${request.askId}`} request={request} channel={channel} from={from} />)
          )}
        </ScrollViewContent>
      </ScrollView>
    </View>
  )
}
