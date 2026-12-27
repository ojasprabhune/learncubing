import { invertMove } from './alg.ts'
import type { Move } from './cube.ts'

// The short runs fingers learn as one motion. Longer runs are listed when they
// turn up across many algorithms.
const TRIGGERS = [
  "R U R' U'", "U R U' R'", "R' F R F'", "F R' F' R", "R U R' F'", "F R U' R'", "R' F R2 U' R'",
  "R U R' U", "R' U' R U'", "R' U' R U", "R U' R' U'", "R U' R' U", "R' U R U'",
  "R U R'", "R U' R'", "R U2 R'", "R' U' R", "R' U R", "R' U2 R", "R D R'", "R D' R'", "R' D R", "R' D' R", "R B' R'", "R' F R", "R' F' R",
  "L' U' L U", "U' L' U L", "L F' L' F", "F' L F L'", "L' U' L", "L' U L", "L' U2 L", "L U L'", "L U' L'", "L U2 L'",
  "r U R' U'", "r U r'", "r U' r'", "r U2 r'", "r' U' r", "r' U r", "r' U2 r",
  "M' U M", "M' U2 M", "M U M'", "M' U' M", "M2 U M2", "M2 U' M2", "M2 U M", "M2 U' M", "M' U M2", "M' U' M2",
].map((t) => t.split(' '))

/** Split an algorithm into the pieces you'd drill it in: familiar triggers where there are any, short runs elsewhere. */
export function chunk(moves: readonly Move[]): Move[][] {
  const best: { cost: number; cut: { t: Move[]; known: boolean }[] }[] = [{ cost: 0, cut: [] }]
  for (let i = 1; i <= moves.length; i++) {
    let b = { cost: best[i - 1].cost + 1.02, cut: [...best[i - 1].cut, { t: [moves[i - 1]], known: false }] }
    for (const t of TRIGGERS) {
      const n = t.length
      if (n > i || !t.every((m, k) => m === moves[i - n + k])) continue
      // A four-move trigger is worth a little more than three moves and a spare.
      const cost = best[i - n].cost + (n > 3 ? 0.8 : 1)
      if (cost < b.cost - 1e-9) b = { cost, cut: [...best[i - n].cut, { t, known: true }] }
    }
    best.push(b)
  }
  const out: { t: Move[]; known: boolean }[] = []
  for (const g of best[moves.length].cut) {
    const last = out.at(-1)
    if (!g.known && last && !last.known) last.t = [...last.t, ...g.t]
    else out.push(g)
  }
  // A single turn left over at the end reads better as part of the last piece,
  // unless it undoes the first, as in F (R U R' U') F'.
  const [before, end] = out.slice(-2)
  const wraps = out[0]?.t.length === 1 && end?.t[0] === invertMove(out[0].t[0])
  if (end?.t.length === 1 && before.t.length <= 4 && !wraps) out.splice(-2, 2, { t: [...before.t, ...end.t], known: true })
  // Long stretches with nothing familiar still split into threes and fours.
  return out.flatMap(({ t, known }) => {
    if (known || t.length <= 4) return [[...t]]
    const parts = Math.ceil(t.length / 4)
    return Array.from({ length: parts }, (_, k) => t.slice(Math.round((k * t.length) / parts), Math.round(((k + 1) * t.length) / parts)))
  })
}
