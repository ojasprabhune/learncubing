// Finds short move sequences between solved and any position.
//
// This is Kociemba's two-phase method. Phase 1 reaches positions that need only
// U, D and half turns; phase 2 finishes. Instead of stopping at the first
// answer it walks up one length at a time and collects several, so the caller
// can pick the most comfortable one.
import { applyMove, splitMove, SOLVED, slotAt, NORMALS, type Face, type Move, type State } from './cube.ts'

const CORNERS = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB']
const EDGES = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR']

const stickers = (piece: string): number[] => {
  const faces = [...piece] as Face[]
  const at = (k: 0 | 1 | 2) => faces.reduce((n, f) => n + NORMALS[f][k], 0)
  return faces.map((f) => slotAt([at(0), at(1), at(2)], NORMALS[f]))
}
const CORNER_SLOTS = CORNERS.map(stickers)
const EDGE_SLOTS = EDGES.map(stickers)
const HOME = new Map<number, [piece: number, sticker: number]>()
for (const list of [CORNER_SLOTS, EDGE_SLOTS]) list.forEach((s, p) => s.forEach((slot, k) => HOME.set(slot, [p, k])))

interface Pieces { cp: number[]; co: number[]; ep: number[]; eo: number[] }

/** Pieces and twists. The first-listed sticker is the reference for orientation. */
export function piecesOf(state: State): Pieces {
  const read = (slots: number[][]) => {
    const perm: number[] = []
    const ori: number[] = []
    for (const s of slots) {
      const at = s.findIndex((slot) => HOME.get(state[slot])![1] === 0)
      perm.push(HOME.get(state[s[0]])![0])
      ori.push(at)
    }
    return { perm, ori }
  }
  const c = read(CORNER_SLOTS)
  const e = read(EDGE_SLOTS)
  return { cp: c.perm, co: c.ori, ep: e.perm, eo: e.ori }
}

export function stateOf({ cp, co, ep, eo }: Pieces): State {
  const state = Uint8Array.from(SOLVED)
  CORNER_SLOTS.forEach((s, i) => s.forEach((_, k) => (state[s[(k + co[i]) % 3]] = CORNER_SLOTS[cp[i]][k])))
  EDGE_SLOTS.forEach((s, i) => s.forEach((_, k) => (state[s[(k + eo[i]) % 2]] = EDGE_SLOTS[ep[i]][k])))
  return state
}

const MOVES: Move[] = ['U', 'R', 'F', 'D', 'L', 'B'].flatMap((f) => [f, f + '2', f + "'"])
const FACE_OF = Uint8Array.from(MOVES, (_, i) => Math.floor(i / 3))
/** Moves allowed in phase 2: any U or D, half turns elsewhere. */
const PHASE2 = MOVES.map((_, i) => i).filter((i) => FACE_OF[i] % 3 === 0 || i % 3 === 1)

/** How each move carries pieces: position i receives piece cp[i], twisted by co[i]. */
const EFFECTS = MOVES.map((m) => piecesOf(applyMove(SOLVED, m)))

const IN_PHASE2 = Uint8Array.from(MOVES, (_, i) => (PHASE2.includes(i) ? 1 : 0))

const rank = (perm: ArrayLike<number>): number => {
  let r = 0
  for (let i = 0; i < perm.length; i++) {
    let smaller = 0
    for (let j = i + 1; j < perm.length; j++) if (perm[j] < perm[i]) smaller++
    r = r * (perm.length - i) + smaller
  }
  return r
}
const unrank = (r: number, n: number): number[] => {
  const digits: number[] = []
  for (let i = 1; i <= n; i++) {
    digits.unshift(r % i)
    r = Math.floor(r / i)
  }
  const pool = Array.from({ length: n }, (_, i) => i)
  return digits.map((d) => pool.splice(d, 1)[0])
}

interface Tables {
  co: Uint16Array; eo: Uint16Array; sl: Uint16Array
  cp: Uint16Array; ep: Uint16Array; sp: Uint16Array
  coSl: Int8Array; eoSl: Int8Array; coEo: Int8Array; cpSp: Int8Array; epSp: Int8Array
  slIndex: Map<number, number>
}
let tables: Tables | null = null

function build(): Tables {
  const effects = EFFECTS
  const N = 18
  const masks: number[] = []
  for (let m = 0; m < 4096; m++) {
    let bits = 0
    for (let b = m; b; b &= b - 1) bits++
    if (bits === 4) masks.push(m)
  }
  const slIndex = new Map(masks.map((m, i) => [m, i]))

  const co = new Uint16Array(2187 * N)
  for (let c = 0; c < 2187; c++) {
    const o: number[] = []
    for (let i = 0, v = c, s = 0; i < 7; i++, v = Math.floor(v / 3)) { o.push(v % 3); s += v % 3; if (i === 6) o.push((3 - (s % 3)) % 3) }
    effects.forEach((e, m) => {
      let v = 0
      for (let i = 6; i >= 0; i--) v = v * 3 + ((o[e.cp[i]] + e.co[i]) % 3)
      co[c * N + m] = v
    })
  }
  const eo = new Uint16Array(2048 * N)
  for (let c = 0; c < 2048; c++) {
    const o = Array.from({ length: 11 }, (_, i) => (c >> i) & 1)
    o.push(o.reduce((a, b) => a ^ b, 0))
    effects.forEach((e, m) => {
      let v = 0
      for (let i = 10; i >= 0; i--) v = v * 2 + (o[e.ep[i]] ^ e.eo[i])
      eo[c * N + m] = v
    })
  }
  const sl = new Uint16Array(495 * N)
  masks.forEach((mask, c) => effects.forEach((e, m) => {
    let v = 0
    for (let i = 0; i < 12; i++) if ((mask >> e.ep[i]) & 1) v |= 1 << i
    sl[c * N + m] = slIndex.get(v)!
  }))

  const cp = new Uint16Array(40320 * N)
  const ep = new Uint16Array(40320 * N)
  for (let c = 0; c < 40320; c++) {
    const p = unrank(c, 8)
    for (const m of PHASE2) {
      const e = effects[m]
      cp[c * N + m] = rank(e.cp.map((j) => p[j]))
      ep[c * N + m] = rank(e.ep.slice(0, 8).map((j) => p[j]))
    }
  }
  const sp = new Uint16Array(24 * N)
  for (let c = 0; c < 24; c++) {
    const p = unrank(c, 4)
    for (const m of PHASE2) sp[c * N + m] = rank(effects[m].ep.slice(8).map((j) => p[j - 8]))
  }

  const all = MOVES.map((_, i) => i)
  const distances = (a: Uint16Array, an: number, b: Uint16Array, bn: number, a0: number, b0: number, moves: number[]) => {
    const dist = new Int8Array(an * bn).fill(-1)
    dist[a0 * bn + b0] = 0
    let layer = new Int32Array(an * bn)
    let next = new Int32Array(an * bn)
    layer[0] = a0 * bn + b0
    for (let d = 1, size = 1; size; d++) {
      let grown = 0
      for (let i = 0; i < size; i++) {
        const y = (layer[i] % bn) * N
        const x = ((layer[i] / bn) | 0) * N
        for (const m of moves) {
          const to = a[x + m] * bn + b[y + m]
          if (dist[to] < 0) { dist[to] = d; next[grown++] = to }
        }
      }
      ;[layer, next] = [next, layer]
      size = grown
    }
    return dist
  }
  const home = slIndex.get(0b111100000000)!
  return {
    co, eo, sl, cp, ep, sp, slIndex,
    coSl: distances(co, 2187, sl, 495, 0, home, all),
    eoSl: distances(eo, 2048, sl, 495, 0, home, all),
    coEo: distances(co, 2187, eo, 2048, 0, 0, all),
    cpSp: distances(cp, 40320, sp, 24, 0, 0, PHASE2),
    epSp: distances(ep, 40320, sp, 24, 0, 0, PHASE2),
  }
}

/** Build the lookup tables ahead of time. Takes about a second, so call it in a worker. */
export const prepareSolver = () => void (tables ??= build())

export interface SolveOptions {
  maxLength?: number
  /** Keep going until this many answers pass `accept`. */
  want?: number
  /** Once one is found, how much longer the others may be. */
  slack?: number
  accept?: (moves: Move[]) => boolean
  /** Search effort per length. A count, not a clock, so results are repeatable. */
  budget?: number
  random?: () => number
}

/** Move sequences that solve the position, shortest found first. */
export function solve(state: State, options: SolveOptions = {}): Move[][] {
  const { maxLength = 22, want = 1, slack = 1, accept = () => true, budget = 150_000, random } = options
  const T = (tables ??= build())
  const N = 18
  const start = piecesOf(state)
  let co0 = 0
  for (let i = 6; i >= 0; i--) co0 = co0 * 3 + start.co[i]
  let eo0 = 0
  for (let i = 10; i >= 0; i--) eo0 = eo0 * 2 + start.eo[i]
  let mask = 0
  start.ep.forEach((p, i) => { if (p >= 8) mask |= 1 << i })
  const sl0 = T.slIndex.get(mask)!
  const home = T.slIndex.get(0b111100000000)!

  const order = MOVES.map((_, i) => i)
  if (random) for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
  // Moves worth trying after each face. Same face twice is wasted, and opposite
  // faces commute, so only one order is allowed. Index 6 means no move yet.
  const after = Array.from({ length: 7 }, (_, last) =>
    Uint8Array.from(order.filter((m) => last === 6 || (last !== FACE_OF[m] && last !== FACE_OF[m] + 3))))
  const after2 = after.map((list) => list.filter((m) => IN_PHASE2[m] === 1))
  const { co: coT, eo: eoT, sl: slT, cp: cpT, ep: epT, sp: spT, coSl, eoSl, coEo, cpSp, epSp } = T

  const found: Move[][] = []
  const seen = new Set<string>()
  const path = new Uint8Array(maxLength + 1)
  let depth = 0
  let nodes = 0
  let stop = false

  const finish = () => {
    const moves = Array.from(path.subarray(0, depth), (m) => MOVES[m])
    const id = moves.join(' ')
    if (seen.has(id)) return
    seen.add(id)
    if (accept(moves) && found.push(moves) >= want) stop = true
  }
  const phase2 = (cp: number, ep: number, sp: number, left: number) => {
    if (++nodes > budget) stop = true
    if (left === 0) { if (cp === 0 && ep === 0 && sp === 0) finish(); return }
    const list = after2[depth ? FACE_OF[path[depth - 1]] : 6]
    for (let i = 0; i < list.length; i++) {
      const m = list[i]
      const c = cpT[cp * N + m]
      const s = spT[sp * N + m]
      if (cpSp[c * 24 + s] >= left) continue
      const e = epT[ep * N + m]
      if (epSp[e * 24 + s] >= left) continue
      path[depth++] = m
      phase2(c, e, s, left - 1)
      depth--
      if (stop) return
    }
  }
  const corners = [new Uint8Array(8), new Uint8Array(8)]
  const edges = [new Uint8Array(12), new Uint8Array(12)]
  const handOver = (left: number) => {
    // A last move from phase 2 means a shorter phase 1 already covered this.
    if (depth && IN_PHASE2[path[depth - 1]]) return
    let k = 0
    corners[0].set(start.cp)
    for (let d = 0; d < depth; d++, k ^= 1) { const from = EFFECTS[path[d]].cp; const a = corners[k], b = corners[k ^ 1]; for (let i = 0; i < 8; i++) b[i] = a[from[i]] }
    const c = rank(corners[k])
    k = 0
    edges[0].set(start.ep)
    for (let d = 0; d < depth; d++, k ^= 1) { const from = EFFECTS[path[d]].ep; const a = edges[k], b = edges[k ^ 1]; for (let i = 0; i < 12; i++) b[i] = a[from[i]] }
    const s = rank(edges[k].subarray(8))
    if (cpSp[c * 24 + s] > left) return
    const e = rank(edges[k].subarray(0, 8))
    if (epSp[e * 24 + s] <= left) phase2(c, e, s, left)
  }
  const phase1 = (co: number, eo: number, sl: number, left: number, rest: number) => {
    if (++nodes > budget) stop = true
    if (left === 0) { if (co === 0 && eo === 0 && sl === home) handOver(rest); return }
    const list = after[depth ? FACE_OF[path[depth - 1]] : 6]
    for (let i = 0; i < list.length; i++) {
      const m = list[i]
      const s = slT[sl * N + m]
      const c = coT[co * N + m]
      if (coSl[c * 495 + s] >= left) continue
      const e = eoT[eo * N + m]
      if (eoSl[e * 495 + s] >= left || coEo[c * 2048 + e] >= left) continue
      path[depth++] = m
      phase1(c, e, s, left - 1, rest)
      depth--
      if (stop) return
    }
  }

  const least = Math.max(T.coSl[co0 * 495 + sl0], T.eoSl[eo0 * 495 + sl0], T.coEo[co0 * 2048 + eo0])
  let limit = maxLength
  for (let length = least; length <= limit; length++) {
    nodes = 0
    stop = found.length >= want
    for (let first = least; first <= length && !stop; first++) phase1(co0, eo0, sl0, first, length - first)
    if (found.length >= want) break
    if (found.length) limit = Math.min(limit, found[0].length + slack)
  }
  return found
}

const COMFORT: Record<string, number> = { U: 1, R: 1, F: 1.15, L: 1.15, D: 1.3, B: 1.9 }
/** Lower is nicer to turn. Back turns are awkward; half turns take a little longer. */
export const effort = (moves: readonly Move[]) =>
  moves.reduce((sum, m) => { const { base, amount } = splitMove(m); return sum + (COMFORT[base] ?? 1.5) + (amount === 2 ? 0.3 : 0) }, 0)
