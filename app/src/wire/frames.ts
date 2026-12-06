// Frames too big for one relay message go as chunks (the desktop's frames.ts).
import type { PhoneChunkFrame, PhoneFrame } from './protocol'

export const CHUNK_CHARS = 512 * 1024
const MAX_PIECES = 128
const STALE_MS = 60_000

export function splitFrame(frame: PhoneFrame, id: () => string, max = CHUNK_CHARS): PhoneFrame[] {
  const text = JSON.stringify(frame)
  if (text.length <= max) return [frame]
  const n = Math.ceil(text.length / max)
  if (n > MAX_PIECES) throw new Error('This message is too large to send.')
  const chunkId = id()
  return Array.from({ length: n }, (_, i) => ({ k: 'chunk', id: chunkId, i, n, s: text.slice(i * max, (i + 1) * max) }))
}

export class Reassembler {
  private open = new Map<string, { parts: (string | undefined)[]; got: number; at: number }>()

  push(frame: PhoneChunkFrame, now: number): PhoneFrame | null {
    for (const [id, p] of this.open) if (now - p.at > STALE_MS) this.open.delete(id)
    const { id, i, n, s } = frame
    const valid =
      typeof id === 'string' && Number.isInteger(n) && n >= 1 && n <= MAX_PIECES &&
      Number.isInteger(i) && i >= 0 && i < n && typeof s === 'string' && s.length <= CHUNK_CHARS
    if (!valid) return null
    let p = this.open.get(id)
    if (!p) {
      if (this.open.size >= 8) return null
      p = { parts: new Array<string | undefined>(n), got: 0, at: now }
      this.open.set(id, p)
    }
    if (p.parts.length !== n || p.parts[i] !== undefined) return null
    p.parts[i] = s
    p.got += 1
    if (p.got < n) return null
    this.open.delete(id)
    try {
      const whole = JSON.parse(p.parts.join('')) as PhoneFrame
      return whole && whole.k !== 'chunk' ? whole : null
    } catch {
      return null
    }
  }
}
