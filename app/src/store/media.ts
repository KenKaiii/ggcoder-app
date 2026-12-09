// Recordings fetched over the phone link in base64 parts (`/proofs/media-part`), written to a
// cache file as they arrive, then played by the system player.
import { LinkError } from '../wire/link'

export interface MediaPart {
  mediaType: string
  size: number
  offset: number
  data: string
}

/** One part of `path`, from `offset`, at most `length` bytes. */
export type PartReader = (path: string, offset: number, length: number) => Promise<MediaPart>

/** Where recordings are cached on the phone (platform `player`). */
export interface RecordingFiles {
  has(name: string, size: number): boolean
  write(name: string, base64: string, append: boolean): void
  remove(name: string): void
}

/** The cache plus the system player (platform `player`). */
export interface RecordingPlayer extends RecordingFiles {
  play(name: string, title: string): Promise<void>
}

export const PART_BYTES = 2 * 1024 * 1024
export const RECORDING_MAX_BYTES = 100 * 1024 * 1024

/** Bytes a base64 string decodes to. */
export function base64Bytes(data: string): number {
  const pad = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
  return (data.length / 4) * 3 - pad
}

/** A cache file name for a recording: the same path and size reuse the file. */
export function cacheName(path: string, size: number): string {
  let a = 0x811c9dc5
  let b = 0x01000193
  for (let i = 0; i < path.length; i++) {
    const c = path.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193) >>> 0
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0
  }
  const ext = /\.([a-z0-9]{1,5})$/i.exec(path)?.[1]?.toLowerCase() ?? 'mp4'
  return `${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}-${size}.${ext}`
}

const mb = (bytes: number): string => `${Math.round(bytes / (1024 * 1024))} MB`

/** Fetch a recording into the cache (or find it there) and return its file name. `onProgress` gets 0..1. */
export async function fetchRecording(read: PartReader, path: string, files: RecordingFiles, onProgress: (done: number) => void = () => {}): Promise<string> {
  const { size } = await read(path, 0, 1)
  if (size <= 0) throw new Error('The recording is empty.')
  if (size > RECORDING_MAX_BYTES) throw new Error(`This recording is ${mb(size)}, too large to play on the phone (${mb(RECORDING_MAX_BYTES)} at most).`)
  const name = cacheName(path, size)
  if (files.has(name, size)) {
    onProgress(1)
    return name
  }
  let offset = 0
  try {
    onProgress(0)
    while (offset < size) {
      const part = await read(path, offset, PART_BYTES)
      const bytes = base64Bytes(part.data)
      if (part.size !== size || part.offset !== offset) throw new Error('The recording changed while it was loading. Try again.')
      if (bytes <= 0) throw new Error('The recording stopped short. Try again.')
      files.write(name, part.data, offset > 0)
      offset += bytes
      onProgress(Math.min(1, offset / size))
    }
  } catch (err) {
    files.remove(name)
    throw err
  }
  if (!files.has(name, size)) {
    files.remove(name)
    throw new Error("The recording didn't save on this phone.")
  }
  return name
}

/** True when the computer can't send recordings (an older desktop, or the demo): show where it plays instead. */
export function playsOnComputerOnly(err: unknown): boolean {
  return err instanceof LinkError && (err.status === 403 || err.status === 404)
}
