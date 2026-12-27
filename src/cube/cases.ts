// Recognising cases straight from a cube state.
//
// Each signature is the same for every way you might meet the case: any turn of
// the top layer before it, and for PLL any turn after. Nothing here knows about
// algorithms, so it can be used to judge them.
import { applyMove, faceAt, permOf, slotAt, NORMALS, SLOTS, SOLVED, type Face, type State, type Vec } from './cube.ts'

export type F2LSlot = 'FR' | 'FL' | 'BL' | 'BR'
export const F2L_SLOTS: readonly F2LSlot[] = ['FR', 'FL', 'BL', 'BR']

const AUF = ['', 'U', 'U2', "U'"] as const
const idx = [...SLOTS.keys()]
const TOP = idx.filter((i) => SLOTS[i].pos[1] === 1)
const BELOW = idx.filter((i) => SLOTS[i].pos[1] < 1)

const turned = (state: State, move: string) => (move ? applyMove(state, move) : state)
const smallest = (list: string[]) => list.reduce((a, b) => (b < a ? b : a))

/** Sticker slots on the piece whose centre is at pos. */
export const pieceSlots = (pos: Vec): number[] => idx.filter((i) => SLOTS[i].pos.every((v, k) => v === pos[k]))

const sum = (...faces: Face[]): Vec => {
  const v = [0, 0, 0]
  for (const f of faces) NORMALS[f].forEach((n, k) => (v[k] += n))
  return [v[0], v[1], v[2]]
}

/** Home slots of an F2L pair: three corner stickers, then two edge stickers, each in a fixed order. */
function pairHomes(slot: F2LSlot): number[] {
  const [fb, rl] = [slot[0] as Face, slot[1] as Face]
  // Going round the cube, FR FL BL BR are the same slot seen after y turns, so
  // "first side" and "second side" have to rotate with it.
  const [a, b] = slot === 'FR' || slot === 'BL' ? [fb, rl] : [rl, fb]
  const corner = sum('D', a, b)
  const edge = sum(a, b)
  return [slotAt(corner, NORMALS.D), slotAt(corner, NORMALS[a]), slotAt(corner, NORMALS[b]), slotAt(edge, NORMALS[a]), slotAt(edge, NORMALS[b])]
}
export const PAIR_HOMES = Object.fromEntries(F2L_SLOTS.map((s) => [s, pairHomes(s)])) as Record<F2LSlot, number[]>

const CROSS = BELOW.filter((i) => {
  const p = SLOTS[i].pos
  return p[1] === -1 && Math.abs(p[0]) + Math.abs(p[2]) === 1
})

export const crossSolved = (state: State) => CROSS.every((i) => state[i] === i)
export const slotSolved = (state: State, slot: F2LSlot) => PAIR_HOMES[slot].every((i) => state[i] === i)
export const openSlots = (state: State) => F2L_SLOTS.filter((s) => !slotSolved(state, s))
export const f2lSolved = (state: State) => BELOW.every((i) => state[i] === i)
export const topOriented = (state: State) => TOP.every((i) => (faceAt(state, i) === 'U') === (SLOTS[i].face === 'U'))
export const solvedUpToTopTurn = (state: State) => AUF.some((a) => turned(state, a).every((v, i) => v === i))

/** Which top-layer stickers show the top colour, read the same from any side. */
export function ollSignature(state: State): string | null {
  if (!f2lSolved(state)) return null
  return smallest(AUF.map((a) => {
    const s = turned(state, a)
    return TOP.map((i) => (faceAt(s, i) === 'U' ? '1' : '0')).join('')
  }))
}

const topCycle = (state: State) => {
  // The same arrangement seen from each side: relabel the pieces and turn the layer.
  const all: string[] = []
  for (const before of AUF)
    for (const after of AUF) {
      const s = turned(state, after)
      const relabel = before ? permOf(before) : SOLVED
      all.push(TOP.map((i) => String.fromCharCode(65 + relabel[s[i]])).join(''))
    }
  return smallest(all)
}

export function pllSignature(state: State): string | null {
  return f2lSolved(state) && topOriented(state) ? topCycle(state) : null
}

/** Where the pair's five stickers are. Null if the cross or another slot is broken. */
export function f2lSignature(state: State, slot: F2LSlot, alsoOpen: readonly F2LSlot[] = []): string | null {
  const open: readonly F2LSlot[] = [slot, ...alsoOpen]
  if (!crossSolved(state) || !F2L_SLOTS.every((s) => open.includes(s) || slotSolved(state, s))) return null
  const spins = { FR: '', FL: "y'", BL: 'y2', BR: 'y' }[slot]
  return smallest(AUF.map((a) => {
    const s = turned(state, a)
    const at = new Uint8Array(54)
    s.forEach((home, i) => (at[home] = i))
    const spin = spins ? permOf(spins) : SOLVED
    return PAIR_HOMES[slot].map((h) => String.fromCharCode(65 + spin[at[h]])).join('')
  }))
}

/** Top orientation plus where the corners go, ignoring the edges' order. */
export function collSignature(state: State): string | null {
  if (!f2lSolved(state)) return null
  const corners = TOP.filter((i) => SLOTS[i].pos[0] !== 0 && SLOTS[i].pos[2] !== 0)
  const edgesUp = TOP.filter((i) => !corners.includes(i)).every((i) => (faceAt(state, i) === 'U') === (SLOTS[i].face === 'U'))
  if (!edgesUp) return null
  const all: string[] = []
  for (const before of AUF)
    for (const after of AUF) {
      const s = turned(state, after)
      const relabel = before ? permOf(before) : SOLVED
      all.push(corners.map((i) => String.fromCharCode(65 + relabel[s[i]])).join(''))
    }
  return smallest(all)
}

/** The pair about to go in at front right, plus which top stickers show the top colour. */
export function wvSignature(state: State): string | null {
  if (!crossSolved(state) || openSlots(state).join() !== 'FR') return null
  return smallest(AUF.map((a) => {
    const s = turned(state, a)
    const pair = PAIR_HOMES.FR.map((h) => String.fromCharCode(65 + s.indexOf(h))).join('')
    return pair + idx.map((i) => (faceAt(s, i) === 'U' ? '1' : '0')).join('')
  }))
}
