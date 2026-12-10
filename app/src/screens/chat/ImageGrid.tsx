import { useEffect, useRef, useState } from 'react'
import { Image, View, type ViewRef } from 'nitro-ui-renderer'
import { showImages } from '../../platform'
import { useTheme } from '../../theme'
import { dataUrlImage } from '../../ui/data-image'
import { dataUrlSize } from '../../ui/image-size'
import { imageTiles } from '../../ui/image-tiles'
import { Tap } from '../../ui/Tap'

/** Every chat row has the same column; the last one measured sizes the next at once. */
let lastWidth = 0

const nameOf = (path: string | undefined, i: number): string => path?.split('/').pop() || `Image ${i + 1}`

/** Opens images full screen: pinch to zoom, swipe between them. */
export function viewImages(images: readonly { src: string; path?: string | undefined }[], index: number): void {
  void showImages(
    images.map((i) => i.src),
    images.map((i, n) => nameOf(i.path, n)),
    index,
  ).catch(() => {})
}

/** Images in a row (a tool's screenshots, your attachments): whole and at their shape; a tap opens them full screen. */
export function ImageGrid({ images, align = 'flex-start' }: { images: { src: string; path?: string }[]; align?: 'flex-start' | 'flex-end' }) {
  const t = useTheme()
  const host = useRef<ViewRef>(null)
  const [room, setRoom] = useState(lastWidth)
  useEffect(() => {
    const id = setTimeout(() => {
      const w = Math.round(host.current?.getFrame().width ?? 0)
      if (w > 0) {
        lastWidth = w
        setRoom(w)
      }
    }, 0)
    return () => clearTimeout(id)
  }, [])
  const shown = images.filter((i) => dataUrlImage(i.src))
  const tiles = imageTiles(shown.map((i) => dataUrlSize(i.src)), room || 320, t.space.sm)
  const many = shown.length > 1
  return (
    <View ref={host} layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm, justifyContent: align, alignSelf: 'stretch' }}>
      {shown.map((img, i) => (
        <Tap
          key={i}
          onPress={() => viewImages(shown, i)}
          label={many ? `${nameOf(img.path, i)}, image ${i + 1} of ${shown.length}` : nameOf(img.path, i)}
          hint="Opens it full screen, to zoom in"
          layout={{ width: tiles[i]!.width, height: tiles[i]!.height, overflow: 'hidden', borderWidth: 1 }}
          style={{ cornerRadius: t.radius.control, borderColor: t.c.hairline }}
        >
          <Image image={dataUrlImage(img.src)!} resizeMode="contain" layout={{ width: '100%', height: '100%' }} />
        </Tap>
      ))}
    </View>
  )
}
