import { describe, expect, it } from 'vitest'
import { formatAlg, invertAlg, mirrorAlg, parseAlg, simplify } from '../src/cube/alg.ts'
import { applyMoves, FACES, isSolved, sameState, SOLVED, upright } from '../src/cube/cube.ts'
import { isJustUndo, toFaceTurns } from '../src/cube/frames.ts'
import { piecesOf, stateOf } from '../src/cube/solver.ts'

const run = (a: string) => applyMoves(SOLVED, parseAlg(a))
const same = (a: string, b: string) => expect(formatAlg(parseAlg(a)) && sameState(run(a), run(b))).toBe(true)
const order = (a: string) => { let s = SOLVED; let n = 0; do { s = applyMoves(s, parseAlg(a)); n++ } while (!sameState(s, SOLVED)); return n }

describe('moves', () => {
  it('every move repeats after four turns', () => {
    for (const m of [...FACES, ...'rludfbMESxyz']) expect(order(m)).toBe(4)
  })
  it('matches known sequence lengths', () => {
    expect(order("R U R' U'")).toBe(6)
    expect(order("R U R' U R U2 R'")).toBe(6)
    expect(order('R U')).toBe(105)
    expect(order('M E S')).toBeGreaterThan(1)
  })
  it('wide turns, slices and rotations agree with each other', () => {
    same('r', "R M'"); same('l', 'L M'); same('u', "U E'"); same('d', 'D E'); same('f', 'F S'); same('b', "B S'")
    same('x', "R M' L'"); same('y', "U E' D'"); same('z', "F S B'")
  })
})

describe('notation', () => {
  it('reads the ways people write algorithms', () => {
    expect(parseAlg("(R U R’ U') Rw2 fw' U2' R3")).toEqual(['R', 'U', "R'", "U'", 'r2', "f'", 'U2', "R'"])
    expect(parseAlg("RUR'U'")).toEqual(['R', 'U', "R'", "U'"])
    expect(() => parseAlg('R Q')).toThrow('"Q" is not a move')
  })
  it('inverts, mirrors and simplifies', () => {
    expect(formatAlg(invertAlg(parseAlg("R U2 F'")))).toBe("F U2 R'")
    expect(formatAlg(mirrorAlg(parseAlg("R U R' M x")))).toBe("L' U' L M x")
    expect(formatAlg(simplify(parseAlg("R R U D U' D' F F' R")))).toBe("R'")
  })
  it('rewrites any algorithm as plain face turns', () => {
    for (const a of ["r U R' U' M U R U' R'", "x R' U R' D2 R U' R' D2 R2 x'", "y' f R f' S E2 d", "M2 U M U2 M' U M2", "l' b u' z' R S' x2 F E'"]) {
      const flat = toFaceTurns(parseAlg(a))
      expect(flat.every((m) => 'URFDLB'.includes(m[0]))).toBe(true)
      expect(sameState(upright(run(a)), applyMoves(SOLVED, flat))).toBe(true)
    }
  })
  it('spots a setup that is only the algorithm backwards', () => {
    const alg = parseAlg("r U R' U' r' F R F'")
    expect(isJustUndo(['U', ...toFaceTurns(invertAlg(toFaceTurns(alg)))], alg)).toBe(true)
    expect(isJustUndo(parseAlg("R U F' L2"), alg)).toBe(false)
  })
})

it('pieces convert to stickers and back', () => {
  const s = applyMoves(SOLVED, parseAlg("R U2 F' L D B2 R' U L2"))
  expect(sameState(stateOf(piecesOf(s)), s)).toBe(true)
  expect(isSolved(applyMoves(SOLVED, ['x', "y'"]))).toBe(true)
})
