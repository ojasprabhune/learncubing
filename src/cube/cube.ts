// The cube as 54 stickers.
//
// Every sticker slot is described by where it sits (x, y, z) and which way it
// faces. Moves are worked out by rotating those positions, so wide turns,
// slices and whole-cube rotations need no special cases. The 3D view uses the
// same geometry, which is what lets the tests compare the two directly.
//
// Axes: x points right, y points up, z points at you.

export type Face = 'U' | 'R' | 'F' | 'D' | 'L' | 'B'
export const FACES: readonly Face[] = ['U', 'R', 'F', 'D', 'L', 'B']

export type Vec = readonly [number, number, number]

export interface Slot {
  face: Face
  /** Centre of the small cube this sticker is on. */
  pos: Vec
  /** Outward direction of the sticker. */
  normal: Vec
}

export const NORMALS: Record<Face, Vec> = {
  U: [0, 1, 0],
  R: [1, 0, 0],
  F: [0, 0, 1],
  D: [0, -1, 0],
  L: [-1, 0, 0],
  B: [0, 0, -1],
}

/** For each face, the directions of "one column right" and "one row down" as you look at it. */
const FACE_AXES: Record<Face, { right: Vec; down: Vec }> = {
  U: { right: [1, 0, 0], down: [0, 0, 1] },
  R: { right: [0, 0, -1], down: [0, -1, 0] },
  F: { right: [1, 0, 0], down: [0, -1, 0] },
  D: { right: [1, 0, 0], down: [0, 0, -1] },
  L: { right: [0, 0, 1], down: [0, -1, 0] },
  B: { right: [-1, 0, 0], down: [0, -1, 0] },
}

export const SLOTS: readonly Slot[] = FACES.flatMap((face) => {
  const n = NORMALS[face]
  const { right, down } = FACE_AXES[face]
  return Array.from({ length: 9 }, (_, i): Slot => {
    const c = (i % 3) - 1
    const r = Math.floor(i / 3) - 1
    const at = (k: 0 | 1 | 2) => n[k] + right[k] * c + down[k] * r
    return { face, normal: n, pos: [at(0), at(1), at(2)] }
  })
})

const key = (pos: Vec, normal: Vec) => [...pos, ...normal].map((v) => v + 0).join()
const SLOT_INDEX = new Map(SLOTS.map((s, i) => [key(s.pos, s.normal), i]))

export function slotAt(pos: Vec, normal: Vec): number {
  const i = SLOT_INDEX.get(key(pos, normal))
  if (i === undefined) throw new Error(`no sticker at ${pos} facing ${normal}`)
  return i
}

/** state[i] is the home slot of the sticker now sitting in slot i. */
export type State = Uint8Array

export const SOLVED: State = Uint8Array.from({ length: 54 }, (_, i) => i)

export interface Turn {
  axis: 0 | 1 | 2
  /** Which layers along the axis move. */
  layers: readonly number[]
  /** Quarter turns counter-clockwise about the positive axis: -1, 1 or 2. */
  quarters: number
}

/** Rotate a vector by quarter turns counter-clockwise about an axis. */
export function rotate(v: Vec, axis: 0 | 1 | 2, quarters: number): Vec {
  let [x, y, z] = v
  for (let n = ((quarters % 4) + 4) % 4; n > 0; n--) {
    if (axis === 0) [y, z] = [-z, y]
    else if (axis === 1) [z, x] = [-x, z]
    else [x, y] = [-y, x]
  }
  return [x + 0, y + 0, z + 0]
}

const ALL = [-1, 0, 1]
// Clockwise as seen from outside the face means -1 about a positive axis.
const BASE: Record<string, Turn> = {
  R: { axis: 0, layers: [1], quarters: -1 },
  L: { axis: 0, layers: [-1], quarters: 1 },
  U: { axis: 1, layers: [1], quarters: -1 },
  D: { axis: 1, layers: [-1], quarters: 1 },
  F: { axis: 2, layers: [1], quarters: -1 },
  B: { axis: 2, layers: [-1], quarters: 1 },
  r: { axis: 0, layers: [0, 1], quarters: -1 },
  l: { axis: 0, layers: [-1, 0], quarters: 1 },
  u: { axis: 1, layers: [0, 1], quarters: -1 },
  d: { axis: 1, layers: [-1, 0], quarters: 1 },
  f: { axis: 2, layers: [0, 1], quarters: -1 },
  b: { axis: 2, layers: [-1, 0], quarters: 1 },
  M: { axis: 0, layers: [0], quarters: 1 },
  E: { axis: 1, layers: [0], quarters: 1 },
  S: { axis: 2, layers: [0], quarters: -1 },
  x: { axis: 0, layers: ALL, quarters: -1 },
  y: { axis: 1, layers: ALL, quarters: -1 },
  z: { axis: 2, layers: ALL, quarters: -1 },
}

/** A move as written: "R", "U'", "r2", "x". */
export type Move = string

export function splitMove(move: Move): { base: string; amount: 1 | 2 | 3 } {
  const base = move[0]
  const suffix = move.slice(1)
  if (!(base in BASE) || !['', "'", '2'].includes(suffix)) throw new Error(`unknown move "${move}"`)
  return { base, amount: suffix === '' ? 1 : suffix === '2' ? 2 : 3 }
}

export function turnOf(move: Move): Turn {
  const { base, amount } = splitMove(move)
  const t = BASE[base]
  return { ...t, quarters: amount === 2 ? 2 * t.quarters : amount === 3 ? -t.quarters : t.quarters }
}

const permCache = new Map<Move, Uint8Array>()

/** perm[i] is the slot that the sticker in slot i moves to. */
export function permOf(move: Move): Uint8Array {
  let perm = permCache.get(move)
  if (!perm) {
    const { axis, layers, quarters } = turnOf(move)
    perm = Uint8Array.from(SLOTS, (s, i) =>
      layers.includes(s.pos[axis]) ? slotAt(rotate(s.pos, axis, quarters), rotate(s.normal, axis, quarters)) : i,
    )
    permCache.set(move, perm)
  }
  return perm
}

export function applyMove(state: State, move: Move): State {
  const perm = permOf(move)
  const next = new Uint8Array(54)
  for (let i = 0; i < 54; i++) next[perm[i]] = state[i]
  return next
}

export const applyMoves = (state: State, moves: readonly Move[]): State => moves.reduce(applyMove, state)

export const sameState = (a: State, b: State) => a.every((v, i) => v === b[i])

/** The colour, named by home face, showing in a slot. */
export const faceAt = (state: State, slot: number): Face => SLOTS[state[slot]].face

const CENTERS = FACES.map((f) => slotAt(NORMALS[f], NORMALS[f]))

/** The 24 whole-cube rotations, as move sequences. */
export const ROTATIONS: readonly (readonly Move[])[] = ['', 'x', 'x2', "x'", 'z', "z'"].flatMap((a) =>
  ['', 'y', 'y2', "y'"].map((b) => [a, b].filter(Boolean)),
)

/** Turn the whole cube so every centre is back home. Lets algorithms end in any grip. */
export function upright(state: State): State {
  if (CENTERS.every((c) => state[c] === c)) return state
  for (const r of ROTATIONS) {
    const s = applyMoves(state, r)
    if (CENTERS.every((c) => s[c] === c)) return s
  }
  throw new Error('centres are not a rotation of a real cube')
}

export const isSolved = (state: State) => sameState(upright(state), SOLVED)

/** Rename the colours so every centre reads as home, without moving anything. */
function recolored(state: State): State {
  for (const r of ROTATIONS) {
    const names = applyMoves(SOLVED, r)
    if (CENTERS.every((c) => names[state[c]] === c)) return state.map((home) => names[home])
  }
  throw new Error('centres are not a rotation of a real cube')
}

/**
 * The position an algorithm solves, seen in the grip you start it from.
 * Undoing "y' R' U R" ends with the cube turned, so the colours are renamed
 * rather than the cube turned back: the slot you see on the right stays there.
 */
export function stateBefore(inverse: readonly Move[]): State {
  return recolored(applyMoves(SOLVED, inverse))
}
