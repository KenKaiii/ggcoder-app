// Images from data URLs, loaded natively.
import { ImageLoader } from 'nitro-ui-renderer/hybrids'
import { fromBase64 } from '../wire/bytes'

const loaders = new Map<string, ImageLoader>()

export function dataUrlImage(src: string): ImageLoader | null {
  const cached = loaders.get(src)
  if (cached) return cached
  const m = /^data:[^;]+;base64,(.+)$/.exec(src)
  if (!m) return null
  const loader = new ImageLoader(async () => {
    const bytes = fromBase64(m[1]!)
    if (!bytes) throw new Error('This image is damaged.')
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  })
  if (loaders.size > 64) loaders.delete(loaders.keys().next().value!)
  loaders.set(src, loader)
  return loader
}
