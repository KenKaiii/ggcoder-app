import { useRef, useState } from 'react'
import { ScrollView, ScrollViewContent, TextInput, View, useKeyboardInset, type TextInputRef } from 'nitro-ui-renderer'
import { useRoute } from 'nitro-ui-navigation'
import { useNav, type Routes } from '../navigation'
import { haptic } from '../platform'
import { useApp, useStore } from '../store/context'
import { useTheme } from '../theme'
import { Button } from '../ui/Button'
import { Screen } from '../ui/Screen'
import { Txt } from '../ui/Txt'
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
  const keyboard = useKeyboardInset()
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

  return (
    <Screen edges={['bottom']}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: t.space.gutter, paddingTop: t.space.lg, paddingBottom: t.space.sm }}>
        <Txt variant="title" tone="bright" layout={{ flex: 1 }}>The plan</Txt>
        <Button label="Close" kind="text" onPress={() => nav.goBack()} />
      </View>
      {review ? (
        <ScrollView layout={{ flex: 1 }}>
          <ScrollViewContent layout={{ paddingHorizontal: t.space.gutter, paddingBottom: t.space.xl }}>
            <ImageReaderContext.Provider value={(path) => store.readImage(key, path)}>
              <Markdown text={review.content} />
            </ImageReaderContext.Provider>
          </ScrollViewContent>
        </ScrollView>
      ) : (
        <View layout={{ flex: 1, paddingHorizontal: t.space.gutter, justifyContent: 'center' }}>
          <Txt variant="read" tone="textSecondary">This plan isn’t waiting any more. It was decided elsewhere.</Txt>
        </View>
      )}
      {review && (
        <View layout={{ paddingHorizontal: t.space.gutter, paddingTop: t.space.sm, paddingBottom: Math.max(t.space.md, keyboard), gap: t.space.sm }}>
          {error && <Txt variant="meta" tone="error">{error}</Txt>}
          {revising ? (
            <>
              <TextInput
                ref={field}
                multiline
                placeholder="What should change?"
                onTextChanged={(c) => setFeedback(c.text)}
                layout={{ minHeight: 88, maxHeight: 160, paddingHorizontal: t.space.sm }}
                style={{ background: t.c.field, cornerRadius: t.radius.control }}
              />
              <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
                <Button label="Back" onPress={() => setRevising(false)} layout={{ flex: 1, height: 48 }} />
                <Button label="Send changes" kind="primary" onPress={() => void decide('revise')} disabled={!feedback.trim()} busy={busy === 'revise'} layout={{ flex: 2, height: 48 }} />
              </View>
            </>
          ) : confirmReject ? (
            <>
              <Txt variant="meta" tone="textSecondary">Reject this plan? The agent drops it and waits for new instructions.</Txt>
              <View layout={{ flexDirection: 'row', gap: t.space.sm }}>
                <Button label="Keep it" onPress={() => setConfirmReject(false)} layout={{ flex: 1, height: 48 }} />
                <Button label="Reject plan" kind="danger" onPress={() => void decide('rejected')} busy={busy === 'rejected'} layout={{ flex: 1, height: 48 }} />
              </View>
            </>
          ) : (
            <>
              <Button label="Accept and build" kind="primary" onPress={() => void decide('accepted')} busy={busy === 'accepted'} layout={{ height: 52 }} haptic="medium" />
              <View layout={{ flexDirection: 'row', gap: t.space.sm, justifyContent: 'space-between' }}>
                <Button label="Revise" onPress={() => setRevising(true)} layout={{ flex: 1, height: 48 }} />
                <Button label="Reject" kind="danger" onPress={() => setConfirmReject(true)} layout={{ height: 48 }} />
              </View>
            </>
          )}
        </View>
      )}
    </Screen>
  )
}
