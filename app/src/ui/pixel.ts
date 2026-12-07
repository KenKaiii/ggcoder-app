// Pixel grids copied from the desktop GG App (gg-app/src/PixelIcon.tsx and PixelCheck.tsx), so both look alike.
export const PIXEL_ICONS = {
  check: ['......#', '.....#.', '#...#..', '.#.#...', '..#....'],
  cross: ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'],
  add: ['...#...', '...#...', '...#...', '#######', '...#...', '...#...', '...#...'],
  plus: ['.........', '....#....', '....#....', '....#....', '.#######.', '....#....', '....#....', '....#....', '.........'],
  back: ['...#', '..#.', '.#..', '#...', '.#..', '..#.', '...#'],
  branch: ['##...##', '##...##', '.#...#.', '.#..#..', '.#.#...', '.##....', '.#.....', '##.....', '##.....'],
  clip: ['.###.', '#...#', '#.#.#', '#.#.#', '#.#.#', '#.#.#', '#.#.#', '#.#..', '.#...'],
  close: ['#.....#', '.#...#.', '..#.#..', '...#...', '..#.#..', '.#...#.', '#.....#'],
  copy: ['..#####', '..#...#', '#####.#', '#...#.#', '#...###', '#...#..', '#####..'],
  cog: ['...#...', '.#####.', '.#...#.', '##.#.##', '.#...#.', '.#####.', '...#...'],
  down: ['...#...', '...#...', '...#...', '#..#..#', '.#.#.#.', '..###..', '...#...'],
  dots: ['.......', '.......', '.......', '#..#..#', '.......', '.......', '.......'],
  file: ['####..', '#..##.', '#....#', '#.##.#', '#....#', '#.##.#', '######'],
  film: ['#######', '#.#.#.#', '#######', '#.....#', '#######', '#.#.#.#', '#######'],
  frame: ['..#...#..', '..#...#..', '#########', '..#...#..', '..#...#..', '..#...#..', '#########', '..#...#..', '..#...#..'],
  gear: ['...###...', '.###.###.', '.#.....#.', '##.....##', '#...#...#', '##.....##', '.#.....#.', '.###.###.', '...###...'],
  goal: ['..#####..', '.#.....#.', '#.......#', '#..###..#', '#..#.#..#', '#..###..#', '#.......#', '.#.....#.', '..#####..'],
  list: ['#.#####', '.......', '#.#####', '.......', '#.#####'],
  bolt: ['....##.', '...##..', '..##...', '.######', '....##.', '...##..', '..##...'],
  right: ['...#...', '....#..', '.....#.', '#######', '.....#.', '....#..', '...#...'],
  send: ['...#...', '..###..', '.#.#.#.', '#..#..#', '...#...', '...#...', '...#...'],
  stop: ['#####', '#####', '#####', '#####', '#####'],
} as const satisfies Record<string, readonly string[]>

export type PixelName = keyof typeof PIXEL_ICONS

// The phone's stroke icon names mapped to the desktop's pixel grids. Names not listed here keep their stroke art.
export const ICON_PIXEL: Readonly<Record<string, PixelName>> = {
  back: 'back',
  branch: 'branch',
  camera: 'frame',
  check: 'check',
  chevronDown: 'down',
  chevronRight: 'right',
  close: 'close',
  compose: 'add',
  copy: 'copy',
  file: 'file',
  goal: 'goal',
  menu: 'list',
  more: 'dots',
  paste: 'clip',
  photo: 'film',
  plus: 'plus',
  send: 'send',
  settings: 'gear',
  spark: 'bolt',
  stop: 'stop',
}

/** A grid's lit pixels as horizontal runs, one rect each. */
export function pixelRuns(rows: readonly string[]): { x: number; y: number; w: number }[] {
  const runs: { x: number; y: number; w: number }[] = []
  rows.forEach((row, y) => {
    let start = -1
    for (let x = 0; x <= row.length; x++) {
      const on = row[x] === '#'
      if (on && start < 0) start = x
      if (!on && start >= 0) {
        runs.push({ x: start, y, w: x - start })
        start = -1
      }
    }
  })
  return runs
}
