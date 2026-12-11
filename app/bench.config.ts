import { casesFor } from './bench/cases'

const here = new URL('./src', import.meta.url).pathname
const cases = await casesFor(here)
// Base commit's code for `bench ab x x-old` (git worktree at /tmp/ggbase).
const old = process.env.BENCH_OLD ? await casesFor('/tmp/ggbase/app/src', '-old') : []

export default {
  time: 10,
  check: 'bun test src',
  cases: [...cases, ...old],
}
