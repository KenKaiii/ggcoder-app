import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { ScrollView, ScrollViewContent, TextInput, View, type TextInputRef } from 'nitro-ui-renderer'
import { useNav } from '../../navigation'
import { haptic, pickFiles, pickPhotos, randomBytes, type PickedFile } from '../../platform'
import type { Attachment } from '../../store/app'
import { useApp, useStore } from '../../store/context'
import { useTheme } from '../../theme'
import { toB64url } from '../../wire/bytes'
import { Icon } from '../../ui/Icon'
import { Tap } from '../../ui/Tap'
import { Txt } from '../../ui/Txt'
import { modelLabel, trigger } from './composer-logic'

export interface ComposerHandle {
  /** Fill the box (a PR card's Request changes) and remember the meta for the next send. */
  prefill(text: string, meta?: Record<string, unknown>): void
}

interface Suggestion {
  key: string
  label: string
  detail?: string
  insert: string
}

const MAX_FILE_BYTES = 20 * 1024 * 1024

const toAttachment = (f: PickedFile): Attachment => ({
  kind: f.kind === 'image' ? 'image' : f.kind === 'video' ? 'video' : 'file',
  name: f.name,
  mediaType: f.mediaType,
  data: f.data,
})

/**
 * The floating message box: attachments, text, the model chip, Send (coral when
 * there's something to send) or Stop, the queue, and `@` files, `/` commands
 * and `!` commands.
 */
export const Composer = forwardRef<ComposerHandle, { sessionKey: string }>(function Composer({ sessionKey }, ref) {
  const t = useTheme()
  const nav = useNav()
  const store = useStore()
  const view = useApp((s) => s.sessions[sessionKey]?.view)
  const online = useApp((s) => s.link === 'online')
  const input = useRef<TextInputRef>(null)
  const [text, setText] = useState('')
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [queueOpen, setQueueOpen] = useState(false)
  const meta = useRef<Record<string, unknown> | undefined>(undefined)
  const commands = useRef<Suggestion[] | null>(null)

  useImperativeHandle(ref, () => ({
    prefill(next, nextMeta) {
      input.current?.setText(next)
      setText(next)
      meta.current = nextMeta
      input.current?.focus()
    },
  }))

  const running = view?.running ?? false
  const hasContent = text.trim().length > 0 || attachments.length > 0
  const shell = text.startsWith('!')
  const mode = view?.state?.mode ?? 'code'

  // Suggestions for the token being typed.
  const tok = useMemo(() => trigger(text), [text])
  useEffect(() => {
    if (!tok) return setSuggestions([])
    let alive = true
    const timer = setTimeout(() => {
      const run = async (): Promise<Suggestion[]> => {
        if (tok.kind === '@') {
          const r = await store.callIn<{ files: { path: string; name: string }[] }>(sessionKey, 'GET', `/files?q=${encodeURIComponent(tok.query)}`)
          return r.files.slice(0, 8).map((f) => ({ key: f.path, label: f.name, detail: f.path, insert: `${text.slice(0, tok.start)}@${f.path} ` }))
        }
        if (tok.kind === '/') {
          commands.current ??= (
            await store.callIn<{ commands: { name: string; description: string }[] }>(sessionKey, 'GET', '/commands')
          ).commands.map((c) => ({ key: c.name, label: `/${c.name}`, detail: c.description, insert: `/${c.name} ` }))
          const q = tok.query.toLowerCase()
          return commands.current.filter((c) => c.key.toLowerCase().includes(q)).slice(0, 8)
        }
        if (mode !== 'code') return []
        const r = await store.callIn<{ suggestions: { command: string; source?: string }[] }>(sessionKey, 'GET', '/shell/suggestions')
        const q = tok.query.trim().toLowerCase()
        return r.suggestions
          .filter((s) => !q || s.command.toLowerCase().includes(q))
          .slice(0, 6)
          .map((s) => ({ key: s.command, label: s.command, ...(s.source ? { detail: s.source } : {}), insert: `!${s.command}` }))
      }
      run()
        .then((list) => alive && setSuggestions(list))
        .catch(() => alive && setSuggestions([]))
    }, 120)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [tok, text, store, sessionKey, mode])

  const choose = (s: Suggestion) => {
    input.current?.setText(s.insert)
    setText(s.insert)
    setSuggestions([])
    haptic('selection')
  }

  const clear = () => {
    input.current?.setText('')
    setText('')
    setAttachments([])
    meta.current = undefined
  }

  const send = useCallback(async () => {
    if (!hasContent || busy) return
    setError(null)
    const words = text.trim()
    try {
      setBusy('send')
      if (shell && attachments.length === 0) {
        const command = words.slice(1).trim()
        if (!command) return
        clear()
        await store.runShell(sessionKey, command, toB64url(randomBytes(12)))
      } else {
        const files = attachments
        const extra = meta.current
        clear()
        await store.send(sessionKey, words, files, extra)
      }
      haptic('light')
    } catch (err) {
      haptic('error')
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }, [hasContent, busy, text, shell, attachments, store, sessionKey])

  const stop = async () => {
    try {
      setBusy('stop')
      haptic('medium')
      await store.cancel(sessionKey)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  const enhance = async () => {
    if (!text.trim() || busy) return
    try {
      setBusy('enhance')
      const r = await store.callIn<{ enhanced: string }>(sessionKey, 'POST', '/enhance', { text }, 90_000)
      if (r.enhanced?.trim()) {
        input.current?.setText(r.enhanced)
        setText(r.enhanced)
        haptic('success')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  const add = async (what: 'photos' | 'files') => {
    setAdding(false)
    try {
      const picked = what === 'photos' ? await pickPhotos(6) : await pickFiles(6, MAX_FILE_BYTES)
      if (picked.length) setAttachments((a) => [...a, ...picked.map(toAttachment)].slice(0, 10))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const cancelQueued = (id: string) => {
    void store.callIn(sessionKey, 'POST', '/queued/cancel', { id }).catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
  }

  const showStop = running && !hasContent
  // Multiline inputs default to 120pt tall; size to the text so a short prompt sits on one line.
  const fieldLines = Math.min(6, Math.max(1, text.split('\n').length, Math.ceil(text.length / 34)))
  const fieldHeight = 22 * fieldLines + 16
  const thinking = view?.state?.thinkingLevel
  const queued = view?.queued
  return (
    <View layout={{ paddingHorizontal: t.space.sm, gap: t.space.xs }}>
      {suggestions.length > 0 && (
        <View layout={{ marginHorizontal: t.space.xs, paddingVertical: t.space.xs, maxHeight: 280 }} style={{ background: t.c.raised, cornerRadius: t.radius.panel }}>
          <ScrollView layout={{ flex: 0 }}>
            <ScrollViewContent>
              {suggestions.map((s) => (
                <Tap key={s.key} onPress={() => choose(s)} label={s.detail ? `${s.label}, ${s.detail}` : s.label} layout={{ paddingHorizontal: t.space.md, justifyContent: 'center' }}>
                  <Txt variant="body" tone="text" mono={tok?.kind !== '/'} numberOfLines={1}>{s.label}</Txt>
                  {s.detail ? <Txt variant="caption" tone="textDim" numberOfLines={1}>{s.detail}</Txt> : null}
                </Tap>
              ))}
            </ScrollViewContent>
          </ScrollView>
        </View>
      )}
      {queued && queued.count > 0 && (
        <View layout={{ marginHorizontal: t.space.xs, gap: 2 }}>
          <Tap onPress={() => setQueueOpen(!queueOpen)} label={`${queued.count} queued`} expanded={queueOpen} layout={{ flexDirection: 'row', alignItems: 'center', minHeight: 32, paddingHorizontal: t.space.sm }}>
            <Txt variant="caption" tone="textDim" layout={{ flex: 1 }}>{`${queued.count} queued for when the agent is ready`}</Txt>
            <Txt variant="caption" tone="textDim">{queueOpen ? 'Hide' : 'Show'}</Txt>
          </Tap>
          {queueOpen &&
            queued.messages.map((m) => (
              <View key={m.id} layout={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: t.space.sm, gap: t.space.sm }}>
                <Txt variant="meta" tone="textSecondary" numberOfLines={1} layout={{ flex: 1 }}>{m.text}</Txt>
                <Tap onPress={() => cancelQueued(m.id)} label={`Cancel queued message: ${m.text}`} layout={{ paddingHorizontal: t.space.sm, justifyContent: 'center' }}>
                  <Txt variant="caption" tone="error">Cancel</Txt>
                </Tap>
              </View>
            ))}
        </View>
      )}
      {error && <Txt variant="caption" tone="error" layout={{ paddingHorizontal: t.space.md }}>{error}</Txt>}
      <View layout={{ paddingHorizontal: t.space.sm, gap: t.space.xs }}>
        <View layout={{ paddingHorizontal: t.space.xs, paddingVertical: t.space.xs, gap: t.space.xs, borderWidth: 1 }} style={{ background: t.c.field, cornerRadius: t.radius.composer, borderColor: t.c.border }}>
          {attachments.length > 0 && (
            <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.xs, paddingHorizontal: t.space.xs }}>
              {attachments.map((a, i) => (
                <Tap
                  key={`${a.name}-${i}`}
                  onPress={() => setAttachments((list) => list.filter((_, j) => j !== i))}
                  label={`Remove ${a.name}`}
                  layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.xs, paddingHorizontal: t.space.sm, minHeight: 32 }}
                  style={{ background: t.c.washStrong, cornerRadius: t.radius.pill }}
                >
                  <Icon name={a.kind === 'image' ? 'photo' : 'file'} size={14} tone="textSecondary" />
                  <Txt variant="caption" tone="textSecondary" numberOfLines={1}>{a.name}</Txt>
                  <Icon name="close" size={12} tone="textDim" />
                </Tap>
              ))}
            </View>
          )}
          <View layout={{ flexDirection: 'row', alignItems: 'flex-end', gap: t.space.xs }}>
            <Tap onPress={() => setAdding(!adding)} label="Add photos or files" expanded={adding} layout={{ width: 36, height: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="plus" size={20} tone="textSecondary" />
            </Tap>
            <View layout={{ flex: 1, minHeight: 36, justifyContent: 'center' }}>
              {text.length === 0 && (
                <View layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: t.space.sm }} isUserInteractionEnabled={false}>
                  <Txt variant="body" tone="textDim" numberOfLines={1}>{mode === 'code' ? 'Ask GG Coder anything' : 'Message'}</Txt>
                </View>
              )}
              <TextInput
                ref={input}
                multiline
                onTextChanged={(c) => setText(c.text)}
                layout={{ height: fieldHeight, paddingHorizontal: t.space.sm, paddingVertical: 8 }}
              />
            </View>
            {text.trim().length > 0 && !shell && (
              <Tap onPress={() => void enhance()} label="Improve this prompt" disabled={busy !== null} layout={{ width: 36, height: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="spark" size={18} tone={busy === 'enhance' ? 'heat' : 'textSecondary'} />
              </Tap>
            )}
            {showStop ? (
              <Tap onPress={() => void stop()} label="Stop the run" disabled={busy === 'stop' || view?.runState === 'cancelling'} layout={{ width: 36, height: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' }} style={{ background: t.c.heat, cornerRadius: 18 }}>
                <Icon name="stop" size={16} color={t.c.onHeat} />
              </Tap>
            ) : (
              <Tap
                onPress={() => void send()}
                label={shell ? 'Run command' : running ? 'Send (queued until the agent is ready)' : 'Send'}
                disabled={!hasContent || !online || busy === 'send'}
                layout={{ width: 36, height: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' }}
                style={{ background: hasContent ? t.c.heat : t.c.wash, cornerRadius: 18 }}
              >
                <Icon name="send" size={18} color={hasContent ? t.c.onHeat : t.c.textDim} />
              </Tap>
            )}
          </View>
          <View layout={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: t.space.xs }}>
          <Tap
            onPress={() => nav.push('Model', { key: sessionKey })}
            label={`Model ${modelLabel(view?.state?.model)}${thinking ? `, effort ${thinking}` : ''}. Change`}
            layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.xs, paddingHorizontal: t.space.sm, minHeight: 32, flexShrink: 1, borderWidth: 1 }}
            style={{ background: t.c.wash, cornerRadius: t.radius.pill, borderColor: t.c.border }}
          >
            <Txt variant="caption" tone="textSecondary" numberOfLines={1}>{modelLabel(view?.state?.model)}</Txt>
            {thinking ? <Txt variant="caption" tone="textDim">{thinking}</Txt> : null}
          </Tap>
          </View>
          {adding && (
            <View layout={{ flexDirection: 'row', gap: t.space.sm, paddingBottom: t.space.xs, paddingHorizontal: t.space.xs }}>
              <Tap onPress={() => void add('photos')} label="Photos" layout={{ flexDirection: 'row', gap: t.space.xs, alignItems: 'center', paddingHorizontal: t.space.md }} style={{ background: t.c.wash, cornerRadius: t.radius.control }}>
                <Icon name="photo" size={16} tone="textSecondary" />
                <Txt variant="meta" tone="text">Photos</Txt>
              </Tap>
              <Tap onPress={() => void add('files')} label="Files" layout={{ flexDirection: 'row', gap: t.space.xs, alignItems: 'center', paddingHorizontal: t.space.md }} style={{ background: t.c.wash, cornerRadius: t.radius.control }}>
                <Icon name="file" size={16} tone="textSecondary" />
                <Txt variant="meta" tone="text">Files</Txt>
              </Tap>
            </View>
          )}
        </View>
      </View>
    </View>
  )
})
