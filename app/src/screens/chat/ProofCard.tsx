import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Image, View, type ViewRef } from 'nitro-ui-renderer'
import { AccessibleView } from 'app-ggtext'
import { playsOnComputerOnly } from '../../store/media'
import { clipLength, proofState } from '../../store/proof'
import { useTheme } from '../../theme'
import { over } from '../../theme/tokens'
import { dataUrlImage } from '../../ui/data-image'
import { Glyph, type GlyphStatus } from '../../ui/Glyph'
import { Icon } from '../../ui/Icon'
import { Tap } from '../../ui/Tap'
import type { IconName } from '../../ui/icons'
import { Txt } from '../../ui/Txt'
import type { Proof, ProofStage, ProofStep, VisualMedia } from '../../wire/protocol'
import { ImageReaderContext, ReplyImage } from './ReplyImage'
import { ChatCard } from './ChatCard'

const MAX_EVIDENCE = 4

const basename = (p: string): string => p.split(/[/\\]/).pop() ?? p
/** Every card has the same column; the last one measured sizes the next at once. */
let lastWidth = 0
const MAX_HEIGHT = 420

const TARGET: Record<Proof['target'], { icon: IconName; label: string }> = {
  web: { icon: 'globe', label: 'web page' },
  phone: { icon: 'phone', label: 'phone app' },
  desktop: { icon: 'monitor', label: 'desktop app' },
  cli: { icon: 'terminal', label: 'command line' },
}

/** The status mark for a step: the sidebar's glyphs (desktop ProofCard stepGlyph). */
function stepGlyph(status: ProofStep['status'], stage: ProofStage): GlyphStatus {
  if (status === 'pass') return 'ok'
  if (status === 'fail') return 'bad'
  return status === 'pending' && stage === 'running' ? 'run' : 'idle'
}

const STAGE_GLYPH: Record<ProofStage, GlyphStatus> = { plan: 'idle', running: 'run', pass: 'ok', fail: 'bad', partial: 'ask' }

const STEP_WORD: Record<ProofStep['status'], string> = {
  pass: 'passed',
  fail: 'failed',
  pending: 'not run yet',
  skipped: 'skipped',
}

/** Fetch a recording from the computer and play it full screen; `onProgress` gets 0..1. */
export type PlayRecording = (video: VisualMedia, onProgress: (done: number) => void) => Promise<void>
export const RecordingPlayerContext = createContext<PlayRecording | null>(null)

type Playback = { kind: 'idle' } | { kind: 'loading'; done: number } | { kind: 'error'; message: string } | { kind: 'computer' }

/**
 * A recording the agent made (desktop VideoCard): its poster, length and name. A tap fetches it
 * from the computer and plays it full screen; a computer that can't send it keeps it there.
 */
export function VideoCard({ video }: { video: VisualMedia }) {
  const t = useTheme()
  const read = useContext(ImageReaderContext)
  const play = useContext(RecordingPlayerContext)
  const [playback, setPlayback] = useState<Playback>(play ? { kind: 'idle' } : { kind: 'computer' })
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const [poster, setPoster] = useState<string | null>(null)
  const host = useRef<ViewRef>(null)
  const [width, setWidth] = useState(lastWidth)
  useEffect(() => {
    const id = setTimeout(() => {
      const w = Math.round(host.current?.getFrame().width ?? 0)
      if (w > 0) {
        lastWidth = w
        setWidth(w)
      }
    }, 0)
    return () => clearTimeout(id)
  }, [])
  useEffect(() => {
    if (!video.poster || !read) return
    let alive = true
    read(video.poster).then(
      (url) => alive && setPoster(url),
      () => {},
    )
    return () => {
      alive = false
    }
  }, [video.poster, read])
  const name = basename(video.path)
  const length = clipLength(video.durationMs)
  const loader = poster ? dataUrlImage(poster) : null
  // The box takes the clip's shape up front, so the poster arriving never moves the chat.
  const ratio = video.width && video.height ? video.width / video.height : 16 / 9
  const room = width || 320
  const height = Math.round(Math.min(MAX_HEIGHT, room / ratio))
  const boxWidth = Math.round(Math.min(room, height * ratio))
  const start = () => {
    if (!play || playback.kind === 'loading' || playback.kind === 'computer') return
    setPlayback({ kind: 'loading', done: 0 })
    play(video, (done) => alive.current && setPlayback({ kind: 'loading', done })).then(
      () => alive.current && setPlayback({ kind: 'idle' }),
      (err: unknown) => {
        if (!alive.current) return
        if (playsOnComputerOnly(err)) setPlayback({ kind: 'computer' })
        else setPlayback({ kind: 'error', message: err instanceof Error ? err.message : String(err) })
      },
    )
  }
  const spoken = `Recording ${name}${length ? `, ${length}` : ''}`
  const caption =
    playback.kind === 'loading'
      ? `Loading ${Math.round(playback.done * 100)}%…`
      : playback.kind === 'computer'
        ? `${name} · plays on your computer`
        : length
          ? `${length} · ${name}`
          : name
  const card = (
    <View ref={host} layout={{ gap: t.space.xs }}>
      <View layout={{ width: boxWidth, height, alignItems: 'center', justifyContent: 'center' }} style={{ background: over(t.c.codeBg, t.c.glass), cornerRadius: t.radius.control }}>
        {loader && <Image image={loader} resizeMode="cover" layout={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} style={{ cornerRadius: t.radius.control }} />}
        <View layout={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }} style={{ background: t.c.panel, cornerRadius: 22 }}>
          <Icon name="play" size={20} tone="text" />
        </View>
        {length && (
          <View layout={{ position: 'absolute', right: t.space.sm, bottom: t.space.sm, paddingHorizontal: t.space.xs + 2, paddingVertical: 2 }} style={{ background: t.c.panel, cornerRadius: 6 }}>
            <Txt variant="caption" tone="text" mono>{length}</Txt>
          </View>
        )}
      </View>
      <Txt variant="caption" tone="textMuted" numberOfLines={1}>{caption}</Txt>
      {playback.kind === 'error' && <Txt variant="caption" tone="error">{`Couldn't play: ${playback.message}`}</Txt>}
    </View>
  )
  if (playback.kind === 'computer') {
    return (
      <AccessibleView isElement role="image" label={`${spoken}. Plays on your computer.`}>
        {card}
      </AccessibleView>
    )
  }
  return (
    <Tap
      onPress={start}
      haptic="selection"
      disabled={playback.kind === 'loading'}
      label={playback.kind === 'loading' ? `${spoken}. ${caption}` : spoken}
      hint="Plays it full screen"
    >
      {card}
    </Tap>
  )
}

/**
 * A Proof the agent recorded (desktop ProofCard): what was checked, each step's result, the
 * screenshots and recordings that show it, and the verdict. One card per Proof, updated in place.
 */
export function ProofCard({ proof }: { proof: Proof }) {
  const t = useTheme()
  const target = TARGET[proof.target] ?? TARGET.web
  const { word, detail } = proofState(proof)
  const shown = proof.evidence.slice(0, MAX_EVIDENCE)
  const more = proof.evidence.length - shown.length
  return (
    <ChatCard
      label={`Proof: ${proof.title}, ${word}`}
      head={{ icon: target.icon, ref: 'Proof', sub: target.label }}
      title={proof.title}
      // ui-design: keep middot-join — the desktop ProofCard's "<b>State</b> · detail" foot
      foot={{ glyph: STAGE_GLYPH[proof.stage] ?? 'idle', state: word, detail }}
    >
      {proof.summary ? <Txt variant="body" tone="textSecondary">{proof.summary}</Txt> : null}
      {proof.steps.length > 0 && (
        <View layout={{ gap: t.space.xs }}>
          {proof.steps.map((s, i) => (
            <AccessibleView key={i} isElement label={`${s.title}, ${STEP_WORD[s.status]}${s.detail ? `. ${s.detail}` : ''}`}>
              <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'flex-start' }}>
                <View layout={{ paddingTop: 3 }}>
                  <Glyph status={stepGlyph(s.status, proof.stage)} size={14} />
                </View>
                <View layout={{ flex: 1, gap: 2 }}>
                  <Txt variant="body" tone={s.status === 'skipped' ? 'textMuted' : 'text'}>{s.title}</Txt>
                  {s.detail ? <Txt variant="meta" tone="textMuted">{s.detail}</Txt> : null}
                </View>
              </View>
            </AccessibleView>
          ))}
        </View>
      )}
      {shown.map((m) => (m.kind === 'video' ? <VideoCard key={m.path} video={m} /> : <ReplyImage key={m.path} src={m.path} alt={m.label ?? basename(m.path)} />))}
      {more > 0 && proof.reportPath ? (
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
          <Icon name="monitor" size={14} tone="textMuted" />
          <Txt variant="meta" tone="textMuted" layout={{ flex: 1 }}>{`${more} more ${more === 1 ? 'capture' : 'captures'} in the report on your computer`}</Txt>
        </View>
      ) : null}
    </ChatCard>
  )
}
