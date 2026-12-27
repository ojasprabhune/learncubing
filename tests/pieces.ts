// Builds last-layer and F2L positions by placing pieces directly, never by
// running an algorithm. That makes the coverage tests independent of the data.
import { applyMove, SOLVED, type State } from '../src/cube/cube.ts'
import { piecesOf, stateOf } from '../src/cube/solver.ts'

export const permutations = (items: number[]): number[][] =>
  items.length < 2 ? [items] : items.flatMap((x, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((p) => [x, ...p]))

export const isEven = (p: number[]) => p.reduce((n, a, i) => n + p.slice(i + 1).filter((b) => b < a).length, 0) % 2 === 0

/** All ways to twist four pieces so the total twist cancels. */
export const twists = (base: number) =>
  Array.from({ length: base ** 4 }, (_, n) => [0, 1, 2, 3].map((i) => Math.floor(n / base ** i) % base)).filter((o) => o.reduce((a, b) => a + b) % base === 0)

const home = piecesOf(SOLVED)

/** Top corners are pieces 0-3 and top edges are pieces 0-3. */
export function topLayer(cp: number[], co: number[], ep: number[], eo: number[]): State {
  const p = structuredClone(home)
  for (let i = 0; i < 4; i++) { p.cp[i] = cp[i]; p.co[i] = co[i]; p.ep[i] = ep[i]; p.eo[i] = eo[i] }
  return stateOf(p)
}

/** Put the front-right pair anywhere on top or in its slot, twisted any way. */
export function pairPositions(): State[] {
  const out: State[] = []
  for (const c of [0, 1, 2, 3, 4]) for (const ct of [0, 1, 2]) for (const e of [0, 1, 2, 3, 8]) for (const et of [0, 1]) {
    const p = structuredClone(home)
    ;[p.cp[c], p.cp[4]] = [p.cp[4], p.cp[c]]
    ;[p.ep[e], p.ep[8]] = [p.ep[8], p.ep[e]]
    p.co[c] = ct
    p.eo[e] = et
    out.push(stateOf(p))
  }
  return out
}

export { applyMove }
