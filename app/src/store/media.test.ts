import { describe, expect, test } from 'bun:test'
import { LinkError } from '../wire/link'
import { base64Bytes, cacheName, fetchRecording, PART_BYTES, playsOnComputerOnly, RECORDING_MAX_BYTES, type MediaPart, type RecordingFiles } from './media'

/** A computer holding `bytes` at `path`, answering parts like `/proofs/media-part`. */
function computer(bytes: Buffer, opts: { size?: number } = {}) {
  const calls: [number, number][] = []
  const read = async (_path: string, offset: number, length: number): Promise<MediaPart> => {
    calls.push([offset, length])
    const slice = bytes.subarray(offset, offset + Math.min(length, PART_BYTES))
    return { mediaType: 'video/mp4', size: opts.size ?? bytes.length, offset, data: slice.toString('base64') }
  }
  return { read, calls }
}

function disk() {
  const files = new Map<string, Buffer>()
  const fake: RecordingFiles = {
    has: (name, size) => files.get(name)?.length === size,
    write: (name, base64, append) => {
      const data = Buffer.from(base64, 'base64')
      files.set(name, append ? Buffer.concat([files.get(name) ?? Buffer.alloc(0), data]) : data)
    },
    remove: (name) => void files.delete(name),
  }
  return { fake, files }
}

describe('recordings', () => {
  test('joins parts into the cache file, reporting progress', async () => {
    const bytes = Buffer.alloc(PART_BYTES * 2 + 1234, 7)
    bytes[PART_BYTES + 5] = 9
    const { read, calls } = computer(bytes)
    const { fake, files } = disk()
    const seen: number[] = []
    const name = await fetchRecording(read, '/p/.gg/browser/video-1.mp4', fake, (d) => seen.push(d))
    expect(name).toBe(cacheName('/p/.gg/browser/video-1.mp4', bytes.length))
    expect(files.get(name)?.equals(bytes)).toBe(true)
    expect(calls).toEqual([[0, 1], [0, PART_BYTES], [PART_BYTES, PART_BYTES], [PART_BYTES * 2, PART_BYTES]])
    expect(seen[0]).toBe(0)
    expect(seen.at(-1)).toBe(1)
  })

  test('reuses a cached recording without fetching it again', async () => {
    const bytes = Buffer.from('a small clip')
    const { fake } = disk()
    await fetchRecording(computer(bytes).read, '/p/v.mp4', fake)
    const again = computer(bytes)
    await fetchRecording(again.read, '/p/v.mp4', fake)
    expect(again.calls).toEqual([[0, 1]])
  })

  test('refuses recordings over the cap and drops a half-written file', async () => {
    const { fake, files } = disk()
    await expect(fetchRecording(computer(Buffer.from('x'), { size: RECORDING_MAX_BYTES + 1 }).read, '/p/v.mp4', fake)).rejects.toThrow('too large')
    let n = 0
    const failing = async (_p: string, offset: number, length: number): Promise<MediaPart> => {
      if (n++ === 2) throw new Error('link dropped')
      return { mediaType: 'video/mp4', size: 10, offset, data: Buffer.alloc(Math.min(length, 4)).toString('base64') }
    }
    await expect(fetchRecording(failing, '/p/v.mp4', fake)).rejects.toThrow('link dropped')
    expect(files.size).toBe(0)
  })

  test('stops when the file changes size partway', async () => {
    const { fake, files } = disk()
    let n = 0
    const growing = async (_p: string, offset: number): Promise<MediaPart> => ({ mediaType: 'video/mp4', size: n++ < 2 ? 10 : 20, offset, data: Buffer.alloc(4).toString('base64') })
    await expect(fetchRecording(growing, '/p/v.mp4', fake)).rejects.toThrow('changed')
    expect(files.size).toBe(0)
  })

  test('names and sizes', () => {
    expect(base64Bytes(Buffer.alloc(5).toString('base64'))).toBe(5)
    expect(base64Bytes(Buffer.alloc(6).toString('base64'))).toBe(6)
    expect(cacheName('/a/b.MOV', 3)).toMatch(/^[0-9a-f]{16}-3\.mov$/)
    expect(cacheName('/a/b.mp4', 3)).not.toBe(cacheName('/a/c.mp4', 3))
  })

  test('older computers and the demo fall back to "plays on your computer"', () => {
    expect(playsOnComputerOnly(new LinkError('Not available from the phone.', 403))).toBe(true)
    expect(playsOnComputerOnly(new LinkError('not found', 404))).toBe(true)
    expect(playsOnComputerOnly(new LinkError('boom', 500))).toBe(false)
    expect(playsOnComputerOnly(new Error('x'))).toBe(false)
  })
})
