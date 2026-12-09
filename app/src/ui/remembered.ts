// Open/closed choices the user made, by key (desktop remembered-toggle.ts). Rows remount as
// the chat recycles them and when a thread is opened again; the choice lives here meanwhile.
import { useCallback, useState } from 'react'

const choices = new Map<string, boolean>()
const CHOICES_MAX = 1000

/** The user's last open/closed choice for `key`, if they made one. */
export function rememberedChoice(key: string): boolean | undefined {
  return choices.get(key)
}

/** Remember the user's open/closed choice for `key`; the oldest go first past the cap. */
export function rememberChoice(key: string, open: boolean): void {
  choices.delete(key)
  choices.set(key, open)
  if (choices.size > CHOICES_MAX) choices.delete(choices.keys().next().value!)
}

/** Forget every choice (tests). */
export function forgetChoices(): void {
  choices.clear()
}

/** FNV-1a over UTF-16 units, as base 36. */
function hash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(36)
}

/** A key for content with no id of its own: what it is, its length and a hash of it. */
export function contentKey(kind: string, text: string): string {
  return `${kind}:${text.length}:${hash(text)}`
}

/** `useState` for an open/closed toggle that keeps the user's choice across remounts. A null key remembers nothing. */
export function useRememberedToggle(key: string | null, initial: boolean): [boolean, (next: boolean) => void] {
  const [open, setOpen] = useState(() => (key === null ? undefined : choices.get(key)) ?? initial)
  const set = useCallback(
    (next: boolean) => {
      if (key !== null) rememberChoice(key, next)
      setOpen(next)
    },
    [key],
  )
  return [open, set]
}
