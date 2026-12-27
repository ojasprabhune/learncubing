import { invertAlg, simplify } from './alg.ts'
import { FACES, NORMALS, rotate, splitMove, turnOf, type Face, type Move, type Vec } from './cube.ts'

const SUFFIX = ['', '', '2', "'"]
const OUTER: Record<string, [outer: Face, back: Face]> = {
  r: ['L', 'R'], l: ['R', 'L'], u: ['D', 'U'], d: ['U', 'D'], f: ['B', 'F'], b: ['F', 'B'],
}
const SLICE: Record<string, { faces: [Face, Face]; whole: string }> = {
  M: { faces: ['R', 'L'], whole: 'x' }, E: { faces: ['U', 'D'], whole: 'y' }, S: { faces: ['F', 'B'], whole: 'z' },
}
const named = (v: Vec) => FACES.find((f) => NORMALS[f].every((n, k) => n === v[k]))!
const amt = (n: number) => SUFFIX[((n % 4) + 4) % 4]

/**
 * Rewrite wide turns, slices and rotations as plain face turns on a cube that
 * never rotates. "r" is the same as "L then rotate", and so on.
 */
export function toFaceTurns(moves: readonly Move[]): Move[] {
  const out: Move[] = []
  // Rotations so far, newest first, to find which fixed face is now in each place.
  const spins: { axis: 0 | 1 | 2; quarters: number }[] = []
  const fixed = (face: Face): Face => {
    let v = NORMALS[face]
    for (let i = spins.length - 1; i >= 0; i--) v = rotate(v, spins[i].axis, -spins[i].quarters)
    return named(v)
  }
  const turn = (face: Face, amount: number) => { if (amount % 4) out.push(fixed(face) + amt(amount)) }
  const spin = (move: Move) => { const t = turnOf(move); spins.push({ axis: t.axis, quarters: t.quarters }) }
  for (const move of moves) {
    const { base, amount } = splitMove(move)
    if ('xyz'.includes(base)) spin(move)
    else if (OUTER[base]) {
      turn(OUTER[base][0], amount)
      const t = turnOf(move)
      spins.push({ axis: t.axis, quarters: t.quarters })
    } else if (SLICE[base]) {
      // M is R L' x', S is F' B z, E is U D' y'.
      const { faces, whole } = SLICE[base]
      const sign = base === 'S' ? -1 : 1
      turn(faces[0], sign * amount + 4)
      turn(faces[1], -sign * amount + 4)
      spin(whole + amt(base === 'S' ? amount : -amount))
    } else turn(base as Face, amount)
  }
  return simplify(out)
}

const trimTop = (moves: Move[]) => {
  let a = 0
  let b = moves.length
  while (a < b && moves[a][0] === 'U') a++
  while (b > a && moves[b - 1][0] === 'U') b--
  return moves.slice(a, b).join(' ')
}

/** True if a setup is only the algorithm backwards, ignoring turns of the top at either end. */
export const isJustUndo = (setup: readonly Move[], alg: readonly Move[]) =>
  trimTop(simplify(setup)) === trimTop(toFaceTurns(invertAlgUpright(alg)))

/** The algorithm backwards, written in the grip it starts from. */
function invertAlgUpright(alg: readonly Move[]): Move[] {
  return invertAlg(toFaceTurns(alg))
}
