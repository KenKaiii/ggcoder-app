import { useRef, useState } from 'react'
import { TextInput, View, type TextInputRef } from 'nitro-ui-renderer'
import { useRoute } from 'nitro-ui-navigation'
import { useNav, type Routes } from '../navigation'
import { haptic } from '../platform'
import { useApp, useStore } from '../store/context'
import { useTheme } from '../theme'
import { Glass, RoundKey } from '../ui/Button'
import { GlassKey, Sheet } from '../ui/Page'
import { Txt } from '../ui/Txt'
import { placeholderInk } from './chat/Composer'
import { Markdown } from './chat/Markdown'
import { ImageReaderContext } from './chat/ReplyImage'

/** The plan the agent handed in: read it, then Accept, Revise (with feedback) or Reject. */
export function PlanReviewScreen() {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const route = useRoute() as { params: Routes['PlanReview'] }
  const key = route.params.key
  const review = useApp((s) => s.sessions[key]?.view.planReview ?? null)
  const [revising, setRevising] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [confirmReject, setConfirmReject] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const field = useRef<TextInputRef>(null)

  const decide = async (decision: 'accepted' | 'revise' | 'rejected') => {
    setBusy(decision)
    setError(null)
    try {
      await store.planDecision(key, decision, feedback.trim())
      haptic(decision === 'accepted' ? 'success' : 'light')
      nav.goBack()
    } catch (err) {
      haptic('error')
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  const footer = !review ? null : revising ? (
    <>
      {error && <Txt variant="meta" tone="error">{error}</Txt>}
      <View layout={{ minHeight: 88, maxHeight: 160, overflow: 'hidden' }} style={{ cornerRadius: 22 }}>
        <Glass radius={22} />
        {feedback === '' && (
          <View layout={{ position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: t.space.md, paddingTop: 10 }} isUserInteractionEnabled={false}>
            <Txt variant="read" color={placeholderInk(t.c.text, t.c.field)}>What should change?</Txt>
          </View>
        )}
        <TextInput ref={field} multiline onTextChanged={(c) => setFeedback(c.text)} layout={{ minHeight: 88, maxHeight: 160, paddingHorizontal: t.space.md - 4, paddingVertical: 2 }} />
      </View>
      <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
        <GlassKey plain label="Back" onPress={() => setRevising(false)} flex />
        <GlassKey label="Send changes" onPress={() => void decide('revise')} disabled={!feedback.trim()} busy={busy === 'revise'} flex />
      </View>
    </>
  ) : confirmReject ? (
    <>
      {error && <Txt variant="meta" tone="error">{error}</Txt>}
      <Txt variant="read" tone="textSecondary">Reject this plan? The agent drops it and waits for new instructions.</Txt>
      <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
        <GlassKey plain label="Keep it" onPress={() => setConfirmReject(false)} flex />
        <GlassKey label="Reject plan" danger onPress={() => void decide('rejected')} busy={busy === 'rejected'} flex />
      </View>
    </>
  ) : (
    <>
      {error && <Txt variant="meta" tone="error">{error}</Txt>}
      <GlassKey label="Accept and build" onPress={() => void decide('accepted')} busy={busy === 'accepted'} />
      <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
        <GlassKey plain label="Revise" onPress={() => (setRevising(true), setTimeout(() => field.current?.focus(), 50))} flex />
        <GlassKey label="Reject" danger onPress={() => setConfirmReject(true)} flex />
      </View>
    </>
  )

  return (
    <Sheet title="PLAN" titleKeys={<RoundKey glass icon="close" label="Close" onPress={() => nav.goBack()} />} footer={footer}>
      <View layout={{ paddingHorizontal: t.space.gutter }}>
        {review ? (
          <ImageReaderContext.Provider value={(path) => store.readImage(key, path)}>
            <Markdown text={review.content} />
          </ImageReaderContext.Provider>
        ) : (
          <Txt variant="read" tone="textSecondary">This plan isn’t waiting any more. It was decided elsewhere.</Txt>
        )}
      </View>
    </Sheet>
  )
}
