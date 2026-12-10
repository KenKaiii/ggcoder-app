// How images in a chat row are sized: whole, at their own shape, so none is cropped or spills out of its row.

export interface Size {
  width: number
  height: number
}

/** One image: the column's width, up to this tall. */
export const SINGLE_MAX = 360
/** Two or more: two to a line, each up to this tall. */
export const GRID_MAX = 240
/** Unknown sizes draw as 4:3. */
const FALLBACK = 4 / 3

const shapeOf = (s: Size | null): number => (s && s.width > 0 && s.height > 0 ? s.width / s.height : FALLBACK)

/** Each image's box in a column `room` wide, with `gap` between two on a line. */
export function imageTiles(sizes: readonly (Size | null)[], room: number, gap: number): Size[] {
  const one = sizes.length === 1
  const cell = one ? room : Math.max(1, (room - gap) / 2)
  const most = one ? SINGLE_MAX : GRID_MAX
  return sizes.map((s) => {
    const shape = shapeOf(s)
    const height = Math.min(most, cell / shape)
    return { width: Math.round(height * shape), height: Math.round(height) }
  })
}
