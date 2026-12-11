import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Image, View, type ViewRef } from 'nitro-ui-renderer'
import { Linking } from 'nitro-ui-core'
import { RichTextView } from 'app-ggtext'
import { useTheme } from '../../theme'
import { dataUrlImage } from '../../ui/data-image'
import { dataUrlSize } from '../../ui/image-size'
import { toTextRuns } from '../../ui/runs'
import { Tap } from '../../ui/Tap'
import { Txt } from '../../ui/Txt'
import { viewImages } from './ImageGrid'

/** Reads a local image a reply points at, as a data URL; the chat supplies it for its session. */
export const ImageReaderContext = createContext<((path: string) => Promise<string>) | null>(null)

/** Rasters a reply may carry inline (desktop urlTransform). */
const INLINE = /^data:image\/(png|jpeg|gif|webp|bmp);base64,/i
const WEB = /^https?:\/\//i
const MAX_HEIGHT = 400
/** Every reply has the same column; the last one measured sizes the next image at once. */
let lastWidth = 0

const fileName = (path: string): string => path.replace(/[?#].*$/, '').split(/[\\/]/).filter(Boolean).pop() ?? path

/**
 * An image in a reply (desktop MarkdownImage): a data: image draws as it is, a local file is
 * read through the computer, and a web image (never fetched: no tracking pixels) becomes a link.
 */
export function ReplyImage({ src, alt }: { src: string; alt: string }) {
  const t = useTheme()
  const read = useContext(ImageReaderContext)
  const inline = INLINE.test(src)
  const local = !inline && !WEB.test(src) && !/^data:/i.test(src) ? src : null
  const [loaded, setLoaded] = useState<{ path: string; url: string | null; error?: string } | null>(null)
  const host = useRef<ViewRef>(null)
  const [width, setWidth] = useState(lastWidth)

  useEffect(() => {
    if (!local || !read) return
    let live = true
    read(local).then(
      (url) => live && setLoaded({ path: local, url }),
      (err: unknown) => live && setLoaded({ path: local, url: null, error: err instanceof Error ? err.message : String(err) }),
    )
    return () => {
      live = false
    }
  }, [local, read])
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

  const url = inline ? src : local && read ? (loaded?.path === local ? loaded.url : undefined) : null
  const name = alt || fileName(src)
  let body
  if (url === undefined) {
    body = <Txt variant="meta" tone="textMuted">{`Loading image ${fileName(src)}…`}</Txt>
  } else if (url === null) {
    // A web image, or a file that couldn't be read: say so, and link what can be opened.
    const runs = WEB.test(src) ? [{ text: "Couldn't show image: " }, { text: name, link: src }] : [{ text: `Couldn't show image ${name}${loaded?.error ? `: ${loaded.error}` : ''}` }]
    body = (
      <RichTextView
        runs={toTextRuns(runs)}
        fontSize={t.type.meta}
        color={t.c.textMuted}
        linkColor={t.c.bright}
        onLinkPress={(u) => {
          if (WEB.test(u)) void Linking.openURL(u).catch(() => {})
        }}
      />
    )
  } else {
    const loader = dataUrlImage(url)
    const size = dataUrlSize(url) ?? { width: 4, height: 3 }
    const room = width || 320
    // Fills the column (desktop .md-img), up to 400pt tall.
    let w = room
    let h = (w * size.height) / size.width
    if (h > MAX_HEIGHT) {
      h = MAX_HEIGHT
      w = (h * size.width) / size.height
    }
    body = loader ? (
      <View layout={{ gap: t.space.xs }}>
        <Tap onPress={() => viewImages([{ src: url, path: local ?? name }], 0)} label={alt ? `Image: ${alt}` : `Image ${fileName(src)}`} hint="Opens it full screen, to zoom in" layout={{ width: Math.round(w), height: Math.round(h) }}>
          <Image image={loader} resizeMode="contain" layout={{ width: Math.round(w), height: Math.round(h) }} style={{ cornerRadius: t.radius.panel }} />
        </Tap>
        {local && <Txt variant="caption" tone="textMuted" numberOfLines={1}>{name}</Txt>}
      </View>
    ) : (
      <Txt variant="meta" tone="textMuted">{`Couldn't show image ${name}`}</Txt>
    )
  }
  return <View ref={host} layout={{ marginVertical: t.space.xs }}>{body}</View>
}
