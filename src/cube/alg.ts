import { splitMove, type Move } from './cube.ts'

const TOKEN = /^([RLUDFBMESxyz]|[rludfb]|[RLUDFBrludfb]w)(2'|'2|2|3'|3|'|)$/

/** Read an algorithm as people write it: brackets, curly quotes, Rw or r, repeated spaces. */
export function parseAlg(text: string): Move[] {
  const clean = text
    .replace(/[\u2018\u2019\u02bc`\u2032]/g, "'")
    .replace(/[()[\],]/g, ' ')
    .trim()
  if (!clean) return []
  // Allow moves run together, as in RUR'U'.
  const tokens = clean.split(/\s+/).flatMap((t) => t.match(/[A-Za-z]w?(?:2'|'2|3'|2|3|')?|./g) ?? [])
  return tokens.map((token) => {
    const m = TOKEN.exec(token)
    if (!m) throw new Error(`"${token}" is not a move`)
    const base = m[1].endsWith('w') ? m[1][0].toLowerCase() : m[1]
    return base + (m[2].includes('2') ? '2' : m[2] === '3' ? "'" : m[2] === "3'" ? '' : m[2])
  })
}

export const formatAlg = (moves: readonly Move[]) => moves.join(' ')

const SUFFIX = ['', '', '2', "'"]
const withAmount = (base: string, amount: number): Move | null => (amount % 4 === 0 ? null : base + SUFFIX[amount % 4])

export function invertMove(move: Move): Move {
  const { base, amount } = splitMove(move)
  return withAmount(base, 4 - amount)!
}

export const invertAlg = (moves: readonly Move[]): Move[] => [...moves].reverse().map(invertMove)

const MIRROR_BASE: Record<string, string> = { R: 'L', L: 'R', r: 'l', l: 'r' }

/** Left-right mirror image. M and x keep their direction; everything else reverses. */
export function mirrorMove(move: Move): Move {
  const { base, amount } = splitMove(move)
  if (base === 'M' || base === 'x') return move
  return withAmount(MIRROR_BASE[base] ?? base, 4 - amount)!
}

export const mirrorAlg = (moves: readonly Move[]): Move[] => moves.map(mirrorMove)

const AXIS: Record<string, string> = { R: 'x', L: 'x', U: 'y', D: 'y', F: 'z', B: 'z' }

/** Merge neighbours like R R into R2 and drop pairs that cancel, looking past the opposite face. */
export function simplify(moves: readonly Move[]): Move[] {
  const out: Move[] = []
  for (const move of moves) {
    const { base, amount } = splitMove(move)
    let i = out.length - 1
    const prev = i >= 0 ? splitMove(out[i]).base : ''
    if (prev !== base && AXIS[prev] && AXIS[prev] === AXIS[base]) i--
    if (i >= 0 && splitMove(out[i]).base === base) {
      const merged = withAmount(base, splitMove(out[i]).amount + amount)
      if (merged) out[i] = merged
      else out.splice(i, 1)
    } else out.push(move)
  }
  return out.length === moves.length ? out : simplify(out)
}

const isRotation = (move: Move) => 'xyz'.includes(move[0])

/** Turns made, not counting whole-cube rotations. */
export const turnCount = (moves: readonly Move[]) => moves.filter((m) => !isRotation(m)).length
