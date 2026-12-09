export type KeySize = 'sm' | 'md' | 'lg'

/** The finger's floor (Apple HIG): every key's hit area is at least this tall. */
export const MIN_HIT = 44

/** A key's look per size (desktop .btn, Studio.css): the visible height, text size and side padding. */
export const KEY_SIZES: Readonly<Record<KeySize, { height: number; text: number; icon: number; pad: number }>> = {
  sm: { height: 32, text: 13, icon: 14, pad: 12 },
  md: { height: 44, text: 14, icon: 16, pad: 16 },
  lg: { height: 52, text: 15, icon: 18, pad: 20 },
}

/** How tall the key's tappable area is: never under 44pt, even when it looks smaller. */
export const keyHit = (size: KeySize): number => Math.max(MIN_HIT, KEY_SIZES[size].height)
