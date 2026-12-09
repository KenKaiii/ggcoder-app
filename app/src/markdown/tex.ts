// Math in replies (desktop chat-math.ts + MathFormula.tsx). The desktop typesets TeX with
// KaTeX; the phone has native text only, so a formula reads as Unicode: Greek, operators,
// super/subscripts, a/b fractions and √. TeX it can't read is null, and shows as code, as
// KaTeX's failures do on the desktop.

const SYMBOLS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ϵ', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ',
  iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', omicron: 'ο', pi: 'π', varpi: 'ϖ', rho: 'ρ', varrho: 'ϱ',
  sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ', phi: 'ϕ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  times: '×', cdot: '·', div: '÷', pm: '±', mp: '∓', ast: '∗', star: '⋆', circ: '∘', bullet: '•', oplus: '⊕', otimes: '⊗', odot: '⊙',
  cup: '∪', cap: '∩', setminus: '∖', wedge: '∧', land: '∧', vee: '∨', lor: '∨', neg: '¬', lnot: '¬',
  leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈', equiv: '≡', sim: '∼', simeq: '≃', cong: '≅', propto: '∝',
  ll: '≪', gg: '≫', prec: '≺', succ: '≻', mid: '∣', parallel: '∥', perp: '⊥', models: '⊨', vdash: '⊢',
  in: '∈', notin: '∉', ni: '∋', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇', emptyset: '∅', varnothing: '∅',
  forall: '∀', exists: '∃', nexists: '∄', infty: '∞', partial: '∂', nabla: '∇', aleph: 'ℵ', hbar: 'ℏ', ell: 'ℓ', Re: 'ℜ', Im: 'ℑ', wp: '℘',
  sum: '∑', prod: '∏', coprod: '∐', int: '∫', iint: '∬', iiint: '∭', oint: '∮', bigcup: '⋃', bigcap: '⋂', bigoplus: '⨁', bigotimes: '⨂',
  to: '→', rightarrow: '→', leftarrow: '←', gets: '←', leftrightarrow: '↔', Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔',
  implies: '⇒', impliedby: '⇐', iff: '⇔', mapsto: '↦', longrightarrow: '⟶', longleftarrow: '⟵', Longrightarrow: '⟹', uparrow: '↑',
  downarrow: '↓', nearrow: '↗', searrow: '↘', hookrightarrow: '↪', rightleftharpoons: '⇌',
  ldots: '…', dots: '…', cdots: '⋯', vdots: '⋮', ddots: '⋱', prime: '′', angle: '∠', triangle: '△', square: '□', degree: '°',
  langle: '⟨', rangle: '⟩', lceil: '⌈', rceil: '⌉', lfloor: '⌊', rfloor: '⌋', vert: '|', Vert: '‖', lvert: '|', rvert: '|', lVert: '‖', rVert: '‖',
  lbrace: '{', rbrace: '}', backslash: '∖', therefore: '∴', because: '∵', checkmark: '✓', dagger: '†', S: '§', P: '¶',
  quad: ' ', qquad: '  ', enspace: ' ', thinspace: ' ', space: ' ', cdotp: '·', colon: ':', top: '⊤', bot: '⊥',
}

const FUNCTIONS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'coth',
  'log', 'ln', 'lg', 'exp', 'lim', 'liminf', 'limsup', 'max', 'min', 'sup', 'inf', 'det', 'gcd', 'deg', 'dim', 'ker', 'arg', 'Pr', 'hom',
])

const ACCENTS: Record<string, string> = {
  hat: '̂', widehat: '̂', bar: '̄', overline: '̅', underline: '̲', vec: '⃗', overrightarrow: '⃗',
  dot: '̇', ddot: '̈', tilde: '̃', widetilde: '̃', check: '̌', acute: '́', grave: '̀', breve: '̆',
}

/** Wrappers whose argument is math, shown as it is. */
const MATH_FONTS = new Set(['mathrm', 'mathit', 'mathbf', 'mathsf', 'mathtt', 'boldsymbol', 'bm', 'mathcal', 'mathscr', 'mathfrak', 'boxed', 'overbrace', 'underbrace', 'operatorname'])
/** Wrappers whose argument is text: its spaces count. */
const TEXT_FONTS = new Set(['text', 'textrm', 'textit', 'textbf', 'textsf', 'texttt', 'textnormal', 'mbox', 'hbox'])
/** Commands that change nothing a phone can show. */
const IGNORED = new Set(['limits', 'nolimits', 'displaystyle', 'textstyle', 'scriptstyle', 'scriptscriptstyle', 'rm', 'bf', 'it', 'cal', 'sf', 'tt', 'nonumber', 'notag', 'relax'])
const SIZERS = new Set(['left', 'right', 'middle', 'big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr', 'Bigl', 'Bigr', 'biggl', 'biggr', 'Biggl', 'Biggr'])

const BLACKBOARD: Record<string, string> = { N: 'ℕ', Z: 'ℤ', Q: 'ℚ', R: 'ℝ', C: 'ℂ', P: 'ℙ', H: 'ℍ', E: '𝔼', '1': '𝟙' }

const SUP: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '−': '⁻', '=': '⁼', '(': '⁽', ')': '⁾',
  a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', f: 'ᶠ', g: 'ᵍ', h: 'ʰ', i: 'ⁱ', j: 'ʲ', k: 'ᵏ', l: 'ˡ', m: 'ᵐ', n: 'ⁿ', o: 'ᵒ', p: 'ᵖ', r: 'ʳ', s: 'ˢ',
  t: 'ᵗ', u: 'ᵘ', v: 'ᵛ', w: 'ʷ', x: 'ˣ', y: 'ʸ', z: 'ᶻ', T: 'ᵀ', '∗': '*', '′': '′',
}
const SUB: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', '+': '₊', '−': '₋', '=': '₌', '(': '₍', ')': '₎',
  a: 'ₐ', e: 'ₑ', h: 'ₕ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', l: 'ₗ', m: 'ₘ', n: 'ₙ', o: 'ₒ', p: 'ₚ', r: 'ᵣ', s: 'ₛ', t: 'ₜ', u: 'ᵤ', v: 'ᵥ', x: 'ₓ',
}

const REL = '=<>≤≥≠≈≡∼≃≅∝≪≫≺≻→←↔⇒⇐⇔↦⟶⟵⟹∈∉∋⊂⊆⊃⊇⊨⊢∣'
const BIN = '+−×·÷±∓∪∩∧∨⊕⊗⊙∖∘'

class Unreadable extends Error {}

interface Cursor {
  s: string
  i: number
}

const isLetter = (c: string | undefined) => c !== undefined && /[a-zA-Z]/.test(c)

function skipSpaces(p: Cursor): void {
  while (p.i < p.s.length && /\s/.test(p.s[p.i]!)) p.i++
}

/** One plain character in math mode. */
function plain(c: string): string {
  if (c === '-') return '−'
  if (c === '*') return '∗'
  if (c === "'") return '′'
  if (c === '~') return ' '
  return c
}

/** `{…}` after the opening brace, up to its matching close, as written. */
function rawGroup(p: Cursor): string {
  if (p.s[p.i] !== '{') throw new Unreadable()
  let depth = 0
  const start = p.i + 1
  for (; p.i < p.s.length; p.i++) {
    const c = p.s[p.i]
    if (c === '\\') {
      p.i++
      continue
    }
    if (c === '{') depth++
    else if (c === '}' && --depth === 0) {
      p.i++
      return p.s.slice(start, p.i - 1)
    }
  }
  throw new Unreadable()
}

/** One argument: a `{group}`, a command, or a single character. */
function atom(p: Cursor): string {
  skipSpaces(p)
  const c = p.s[p.i]
  if (c === undefined) throw new Unreadable()
  if (c === '{') {
    p.i++
    const out = seq(p, true)
    if (p.s[p.i] !== '}') throw new Unreadable()
    p.i++
    return out
  }
  if (c === '\\') return command(p)
  if (c === '}' || c === '^' || c === '_' || c === '&') throw new Unreadable()
  p.i++
  return plain(c)
}

const short = (x: string) => /^[\p{L}\p{N}.′]+$/u.test(x) || /^\(.*\)$/.test(x) || [...x].length === 1
const wrap = (x: string) => (short(x) ? x : `(${x})`)

function script(kind: '^' | '_', arg: string): string {
  if (kind === '^' && (arg === '∘' || arg === '°')) return '°'
  if (kind === '^' && /^′+$/.test(arg)) return arg
  const table = kind === '^' ? SUP : SUB
  const chars = [...arg]
  if (chars.length > 0 && chars.every((ch) => table[ch] !== undefined)) return chars.map((ch) => table[ch]).join('')
  // e^iπ would read as (e^i)π: anything past one character keeps its brackets.
  return [...arg].length === 1 ? `${kind}${arg}` : `${kind}(${arg})`
}

function accent(mark: string, arg: string): string {
  const chars = [...arg]
  if (chars.length === 1) return arg + mark
  // A bar over several letters is a bar over each; any other mark sits on the last.
  if (mark === '̄' || mark === '̅' || mark === '̲') return chars.map((ch) => ch + (mark === '̄' ? '̅' : mark)).join('')
  return arg + mark
}

/** A delimiter after \left, \right or \big. */
function delimiter(p: Cursor): string {
  skipSpaces(p)
  const c = p.s[p.i]
  if (c === undefined) throw new Unreadable()
  if (c === '.') {
    p.i++
    return ''
  }
  if (c === '\\') return command(p)
  p.i++
  return c
}

/** Split an environment's body at `\\` (rows) and `&` (cells), outside braces. */
function grid(body: string): string[][] {
  const rows: string[][] = [[]]
  let depth = 0
  let cell = ''
  for (let i = 0; i < body.length; i++) {
    const c = body[i]!
    if (c === '\\' && body[i + 1] === '\\' && depth === 0) {
      rows[rows.length - 1]!.push(cell)
      rows.push([])
      cell = ''
      i++
      continue
    }
    if (c === '\\') {
      cell += c + (body[i + 1] ?? '')
      i++
      continue
    }
    if (c === '{') depth++
    if (c === '}') depth--
    if (c === '&' && depth === 0) {
      rows[rows.length - 1]!.push(cell)
      cell = ''
      continue
    }
    cell += c
  }
  rows[rows.length - 1]!.push(cell)
  return rows.filter((r) => r.some((x) => x.trim() !== ''))
}

const MATRIX_FENCES: Record<string, [string, string]> = {
  matrix: ['', ''], smallmatrix: ['', ''], pmatrix: ['(', ')'], bmatrix: ['[', ']'], Bmatrix: ['{', '}'], vmatrix: ['|', '|'], Vmatrix: ['‖', '‖'],
}
const LINE_ENVS = new Set(['aligned', 'align', 'align*', 'gathered', 'gather', 'gather*', 'split', 'eqnarray', 'eqnarray*', 'multline', 'alignat', 'cases', 'dcases', 'array', 'equation', 'equation*'])

function environment(p: Cursor): string {
  const name = rawGroup(p)
  if (name === 'array' || name === 'alignat') {
    skipSpaces(p)
    if (p.s[p.i] === '{') rawGroup(p)
  }
  // The body runs to the matching \end{name}.
  const open = `\\begin{${name}}`
  const close = `\\end{${name}}`
  let depth = 1
  let at = p.i
  let end = -1
  while (at < p.s.length) {
    const nextOpen = p.s.indexOf(open, at)
    const nextClose = p.s.indexOf(close, at)
    if (nextClose === -1) throw new Unreadable()
    if (nextOpen !== -1 && nextOpen < nextClose) {
      depth++
      at = nextOpen + open.length
      continue
    }
    if (--depth === 0) {
      end = nextClose
      break
    }
    at = nextClose + close.length
  }
  if (end === -1) throw new Unreadable()
  const body = p.s.slice(p.i, end)
  p.i = end + close.length
  const rows = grid(body).map((r) => r.map((cell) => read(cell.trim())))
  const fence = MATRIX_FENCES[name]
  if (fence) return `${fence[0]}${rows.map((r) => r.join(' ')).join('; ')}${fence[1]}`
  if (LINE_ENVS.has(name)) {
    const lines = rows.map((r) => r.join(name.endsWith('cases') ? ' ' : ' ').trim())
    return name.endsWith('cases') ? lines.map((l) => `{ ${l}`).join('\n') : lines.join('\n')
  }
  throw new Unreadable()
}

function command(p: Cursor): string {
  p.i++ // the backslash
  const c = p.s[p.i]
  if (c === undefined) throw new Unreadable()
  if (!isLetter(c)) {
    p.i++
    switch (c) {
      case ',':
      case ':':
      case '>':
      case ';':
        return ' '
      case '!':
        return ''
      case ' ':
        return ' '
      case '\\':
        return '\n'
      case '|':
        return '‖'
      case '{':
      case '}':
      case '%':
      case '$':
      case '&':
      case '#':
      case '_':
        return c
      default:
        throw new Unreadable()
    }
  }
  let name = ''
  while (isLetter(p.s[p.i])) name += p.s[p.i++]
  if (name === 'begin') return environment(p)
  const symbol = SYMBOLS[name]
  if (symbol !== undefined) return symbol
  if (FUNCTIONS.has(name)) {
    // "\sin x" reads "sin x"; "\sin(x)" stays tight.
    const at = p.i
    skipSpaces(p)
    const next = p.s[p.i]
    const spaced = next !== undefined && (/[\p{L}\p{N}]/u.test(next) || (next === '\\' && isLetter(p.s[p.i + 1])))
    if (!spaced) p.i = at
    return spaced ? `${name} ` : name
  }
  if (IGNORED.has(name)) return ''
  if (SIZERS.has(name)) return delimiter(p)
  const mark = ACCENTS[name]
  if (mark) return accent(mark, atom(p))
  if (TEXT_FONTS.has(name)) {
    skipSpaces(p)
    return rawGroup(p).replace(/\\([{}%$&#_ ])/g, '$1')
  }
  if (MATH_FONTS.has(name)) return atom(p)
  switch (name) {
    case 'frac':
    case 'dfrac':
    case 'tfrac':
    case 'cfrac': {
      const a = atom(p)
      const b = atom(p)
      return `${wrap(a)}/${wrap(b)}`
    }
    case 'binom':
    case 'dbinom':
    case 'tbinom': {
      const a = atom(p)
      const b = atom(p)
      return `C(${a}, ${b})`
    }
    case 'sqrt': {
      skipSpaces(p)
      let index = ''
      if (p.s[p.i] === '[') {
        const close = p.s.indexOf(']', p.i)
        if (close === -1) throw new Unreadable()
        index = read(p.s.slice(p.i + 1, close))
        p.i = close + 1
      }
      const arg = atom(p)
      const root = index === '3' ? '∛' : index === '4' ? '∜' : `${index ? script('^', index) : ''}√`
      return `${root}${[...arg].length === 1 ? arg : `(${arg})`}`
    }
    case 'mathbb':
    case 'Bbb':
      return [...atom(p)].map((ch) => BLACKBOARD[ch] ?? ch).join('')
    case 'not': {
      const next = atom(p)
      if (next === '=') return '≠'
      if (next === '∈') return '∉'
      return `${next}̸`
    }
    case 'mod':
    case 'bmod':
      return ' mod '
    case 'pmod':
      return ` (mod ${atom(p)})`
    case 'color':
      skipSpaces(p)
      rawGroup(p)
      return ''
    case 'textcolor':
      skipSpaces(p)
      rawGroup(p)
      return atom(p)
    case 'phantom':
    case 'hphantom':
    case 'vphantom':
      atom(p)
      return ''
    case 'hspace':
    case 'kern':
    case 'mkern':
      skipSpaces(p)
      if (p.s[p.i] === '{') rawGroup(p)
      return ' '
    case 'overset':
    case 'stackrel': {
      atom(p)
      return atom(p)
    }
    case 'underset': {
      atom(p)
      return atom(p)
    }
  }
  throw new Unreadable()
}

/** A run of math until a closing brace (in a group) or the end. */
function seq(p: Cursor, inGroup: boolean): string {
  let out = ''
  while (p.i < p.s.length) {
    const c = p.s[p.i]!
    if (c === '}') {
      if (inGroup) return out
      throw new Unreadable()
    }
    if (c === '{') {
      p.i++
      out += seq(p, true)
      if (p.s[p.i] !== '}') throw new Unreadable()
      p.i++
      continue
    }
    if (c === '\\') {
      out += command(p)
      continue
    }
    if (c === '^' || c === '_') {
      p.i++
      out += script(c, atom(p))
      continue
    }
    if (c === '&' || c === '%') throw new Unreadable()
    if (/\s/.test(c)) {
      p.i++
      continue
    }
    p.i++
    out += plain(c)
  }
  if (inGroup) throw new Unreadable()
  return out
}

/** Spaces around relations and binary operators, as typeset math has them. */
function tidy(text: string): string {
  let out = ''
  for (const ch of text) {
    const prev = out.trimEnd().slice(-1)
    const lineStart = prev === '' || out.endsWith('\n')
    if (REL.includes(ch)) {
      out = `${out.trimEnd()}${lineStart ? '' : ' '}${ch} `
      continue
    }
    if (BIN.includes(ch)) {
      // A sign that starts a term (−x, (−1), = −2) stays tight.
      const unary = lineStart || '([{,;|⟨'.includes(prev) || REL.includes(prev) || BIN.includes(prev)
      out = unary ? `${out}${ch}` : `${out.trimEnd()} ${ch} `
      continue
    }
    out += ch
  }
  return out
    .split('\n')
    .map((line) => line.replace(/ {2,}/g, ' ').trim())
    .join('\n')
}

function read(tex: string): string {
  const p: Cursor = { s: tex, i: 0 }
  return seq(p, false)
}

/** TeX as Unicode text, or null when it isn't TeX the phone can read. */
export function texToText(tex: string): string | null {
  if (!tex.trim()) return null
  try {
    const out = tidy(read(tex))
    return out.trim() ? out : null
  } catch (err) {
    if (err instanceof Unreadable) return null
    throw err
  }
}

/** `$tex$`: no space just inside either `$`, no digit right after the closing one ($5 and $10). Index of the closing `$`, or -1. */
export function dollarEnd(source: string, from: number): number {
  const first = source[from]
  if (first === undefined || /\s/.test(first)) return -1
  for (let at = from; at < source.length; at++) {
    const char = source[at]
    if (char === '\\') {
      at++
      continue
    }
    if (char === '\n' && source[at + 1] === '\n') return -1
    if (char !== '$') continue
    if (/\s/.test(source[at - 1] ?? '') || /\d/.test(source[at + 1] ?? '')) return -1
    return at
  }
  return -1
}

/** Where `close` ends math opened before `from`, skipping `\x` escapes for `$`; -1 if it never does. */
export function mathClose(source: string, from: number, close: string): number {
  for (let at = from; at < source.length; at++) {
    if (source.startsWith(close, at)) return at
    if (source[at] === '\\' && close.startsWith('$')) at++
  }
  return -1
}
