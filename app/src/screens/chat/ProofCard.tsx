import { useContext, useEffect, useRef, useState } from 'react'
import { Image, View, type ViewRef } from 'nitro-ui-renderer'
import { AccessibleView } from 'app-ggtext'
import { clipLength, proofState } from '../../store/proof'
import { useTheme } from '../../theme'
import { over } from '../../theme/tokens'
import { dataUrlImage } from '../../ui/data-image'
import { Glyph, type GlyphStatus } from '../../ui/Glyph'
import { Icon } from '../../ui/Icon'
import type { IconName } from '../../ui/icons'
import { Txt } from '../../ui/Txt'
import type { Proof, ProofStage, ProofStep, VisualMedia } from '../../wire/protocol'
import { ImageReaderContext, ReplyImage } from './ReplyImage'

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

const STEP_WORD: Record<ProofStep['status'], string> = {
  pass: 'passed',
  fail: 'failed',
  pending: 'not run yet',
  skipped: 'skipped',
}

/**
 * A recording the agent made (desktop VideoCard): its poster, length and name. The phone has no
 * player for it, so it says where it plays.
 */
export function VideoCard({ video }: { video: VisualMedia }) {
  const t = useTheme()
  const read = useContext(ImageReaderContext)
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
  return (
    <AccessibleView isElement role="image" label={`Recording ${name}${length ? `, ${length}` : ''}. Plays on your computer.`}>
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
        <Txt variant="caption" tone="textDim" numberOfLines={1}>{`${name} · plays on your computer`}</Txt>
      </View>
    </AccessibleView>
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
    <AccessibleView label={`Proof: ${proof.title}, ${word}`}>
      <View layout={{ padding: t.space.md, gap: t.space.sm }} style={{ background: t.c.panel, cornerRadius: t.radius.panel }}>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm }}>
          <Icon name={target.icon} size={16} tone="textSecondary" />
          <Txt variant="caption" tone="textSecondary" fontWeight="semibold">Proof</Txt>
          <Txt variant="caption" tone="textDim" layout={{ flex: 1 }}>{target.label}</Txt>
        </View>
        <Txt variant="read" tone="bright" fontWeight="medium">{proof.title}</Txt>
        {proof.summary ? <Txt variant="meta" tone="textSecondary">{proof.summary}</Txt> : null}
        {proof.steps.length > 0 && (
          <View layout={{ gap: t.space.xs }}>
            {proof.steps.map((s, i) => (
              <AccessibleView key={i} isElement label={`${s.title}, ${STEP_WORD[s.status]}${s.detail ? `. ${s.detail}` : ''}`}>
                <View layout={{ flexDirection: 'row', gap: t.space.sm, alignItems: 'flex-start' }}>
                  <View layout={{ paddingTop: 3 }}>
                    <Glyph status={stepGlyph(s.status, proof.stage)} size={14} />
                  </View>
                  <View layout={{ flex: 1, gap: 2 }}>
                    <Txt variant="meta" tone={s.status === 'skipped' ? 'textDim' : 'text'}>{s.title}</Txt>
                    {s.detail ? <Txt variant="caption" tone="textDim">{s.detail}</Txt> : null}
                  </View>
                </View>
              </AccessibleView>
            ))}
          </View>
        )}
        {shown.map((m) => (m.kind === 'video' ? <VideoCard key={m.path} video={m} /> : <ReplyImage key={m.path} src={m.path} alt={m.label ?? basename(m.path)} />))}
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, flexWrap: 'wrap' }}>
          {/* The same "<b>State</b> · detail" foot as the desktop's chat cards. */}
          <View layout={{ flexDirection: 'row', flexShrink: 1 }}>
            <Txt variant="caption" tone="text" fontWeight="semibold">{word}</Txt>
            <Txt variant="caption" tone="textSecondary" layout={{ flexShrink: 1 }}>{` · ${detail}`}</Txt>
          </View>
          {more > 0 && proof.reportPath ? <Txt variant="caption" tone="textDim">{`${more} more in the report on your computer`}</Txt> : null}
        </View>
      </View>
    </AccessibleView>
  )
}
