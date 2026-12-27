// cubing.js is a separate cube implementation. Both must agree on where every
// piece ends up, for every algorithm in the app.
import { cube3x3x3 } from 'cubing/puzzles'
import { beforeAll, describe, expect, it } from 'vitest'
import { invertAlg, parseAlg } from '../src/cube/alg.ts'
import { applyMoves, NORMALS, SLOTS, slotAt, SOLVED, type Face, type State } from '../src/cube/cube.ts'
import { SETS } from '../src/data/index.ts'

const CORNERS = ['UFR', 'URB', 'UBL', 'ULF', 'DRF', 'DFL', 'DLB', 'DBR']
const EDGES = ['UF', 'UR', 'UB', 'UL', 'DF', 'DR', 'DB', 'DL', 'FR', 'FL', 'BR', 'BL']
const slots = (piece: string) => {
  const f = [...piece] as Face[]
  const at = (k: 0 | 1 | 2) => f.reduce((n, x) => n + NORMALS[x][k], 0)
  return f.map((x) => slotAt([at(0), at(1), at(2)], NORMALS[x]))
}
const read = (state: State, names: string[]) => {
  const homes = names.map(slots)
  const pieces: number[] = []
  const orientation: number[] = []
  for (const place of homes) {
    const p = homes.findIndex((h) => h.includes(state[place[0]]))
    pieces.push(p)
    orientation.push(place.findIndex((slot) => state[slot] === homes[p][0]))
  }
  return { pieces, orientation }
}

let start: Awaited<ReturnType<typeof cube3x3x3.kpuzzle>>
beforeAll(async () => { start = await cube3x3x3.kpuzzle() })

const agree = (alg: string) => {
  const mine = applyMoves(SOLVED, parseAlg(alg))
  const theirs = start.defaultPattern().applyAlg(parseAlg(alg).join(' ')).patternData
  const c = read(mine, CORNERS)
  const e = read(mine, EDGES)
  expect(theirs.CORNERS.pieces, alg).toEqual(c.pieces)
  expect(theirs.EDGES.pieces, alg).toEqual(e.pieces)
  // cubing.js counts corner twist the other way round.
  expect(theirs.CORNERS.orientation, alg).toEqual(c.orientation.map((v) => (3 - v) % 3))
  expect(theirs.EDGES.orientation, alg).toEqual(e.orientation)
}

it('basic moves agree', () => {
  for (const m of [...'URFDLBrludfbMESxyz']) for (const s of ['', '2', "'"]) agree(m + s)
  agree("R U R' U' F2 L D' B R2")
})

describe.each(SETS)('$name', ({ cases }) => {
  it('every algorithm, alternative and slot', () => {
    for (const c of cases) for (const alg of [c.alg, ...c.alts, ...Object.values(c.slots ?? {})]) {
      agree(alg)
      const solved = start.defaultPattern().applyAlg(invertAlg(parseAlg(alg)).join(' ')).applyAlg(alg)
      expect(solved.experimentalIsSolved({ ignorePuzzleOrientation: true, ignoreCenterOrientation: true }), alg).toBe(true)
    }
  })
})

it('uses all 54 stickers', () => expect(SLOTS.length).toBe(54))
