// The order a folding list draws in: what's there now, with what just left kept where it was.

export interface Kept<T> {
  key: string
  item: T
  /** False while it folds away. */
  present: boolean
}

/** Pure: `next` in order, each entry of `prev` that's gone from it (and not `expired`) kept after the entry it followed. */
export function withLeaving<T>(prev: readonly Kept<T>[], next: readonly { key: string; item: T }[], expired: ReadonlySet<string>): Kept<T>[] {
  const now = new Set(next.map((e) => e.key))
  const after = new Map<string | null, Kept<T>[]>()
  let anchor: string | null = null
  for (const e of prev) {
    if (now.has(e.key)) {
      anchor = e.key
      continue
    }
    if (expired.has(e.key)) continue
    const list = after.get(anchor) ?? []
    list.push({ key: e.key, item: e.item, present: false })
    after.set(anchor, list)
  }
  const out: Kept<T>[] = [...(after.get(null) ?? [])]
  for (const e of next) {
    out.push({ key: e.key, item: e.item, present: true })
    out.push(...(after.get(e.key) ?? []))
  }
  return out
}
