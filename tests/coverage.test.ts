import { describe, expect, it } from 'vitest'
import { invertAlg, parseAlg } from '../src/cube/alg.ts'
import { collSignature, f2lSignature, ollSignature, pllSignature, wvSignature } from '../src/cube/cases.ts'
import { applyMoves, SOLVED, stateBefore, type State } from '../src/cube/cube.ts'
import { ALL_CASES, SETS, type SetId } from '../src/data/index.ts'
import { isEven, pairPositions, permutations, topLayer, twists } from './pieces.ts'

const P = permutations([0, 1, 2, 3])
const id = [0, 1, 2, 3]
const flat = [0, 0, 0, 0]
const signatures = (states: State[], sign: (s: State) => string | null) => {
  const out = new Set(states.map(sign))
  expect(out.has(null)).toBe(false)
  return out as Set<string>
}
const fromData = (set: SetId, sign: (s: State) => string | null) =>
  SETS.find((s) => s.id === set)!.cases.map((c) => sign(stateBefore(invertAlg(parseAlg(c.alg)))))

/** The data must hit every possible case exactly once. */
function covers(set: SetId, count: number, possible: Set<string>, solved: (string | null)[], sign: (s: State) => string | null) {
  for (const s of solved) possible.delete(s!)
  const have = fromData(set, sign)
  expect(possible.size).toBe(count)
  expect(have.length).toBe(count)
  expect(new Set(have)).toEqual(possible)
}

describe('every possible case is taught exactly once', () => {
  it('21 PLL', () => {
    const all = P.flatMap((cp) => P.filter((ep) => isEven(cp) === isEven(ep)).map((ep) => topLayer(cp, flat, ep, flat)))
    expect(all.length).toBe(288)
    covers('pll', 21, signatures(all, pllSignature), [pllSignature(SOLVED)], pllSignature)
  })
  it('57 OLL', () => {
    const all = twists(3).flatMap((co) => twists(2).map((eo) => topLayer(id, co, id, eo)))
    expect(all.length).toBe(216)
    covers('oll', 57, signatures(all, ollSignature), [ollSignature(SOLVED)], ollSignature)
  })
  it('41 F2L', () => {
    const sign = (s: State) => f2lSignature(s, 'FR')
    covers('f2l', 41, signatures(pairPositions(), sign), [sign(SOLVED)], sign)
  })
  it('40 COLL', () => {
    const all = P.flatMap((cp) => twists(3).map((co) => topLayer(cp, co, isEven(cp) ? id : [1, 0, 2, 3], flat)))
    const oriented = P.map((cp) => collSignature(topLayer(cp, flat, isEven(cp) ? id : [1, 0, 2, 3], flat)))
    expect(new Set(oriented).size).toBe(3)
    covers('coll', 40, signatures(all, collSignature), oriented, collSignature)
  })
  it('27 Winter Variation', () => {
    // Take the pair out with R U R', then twist the top corners every way with edges good.
    const all = twists(3).map((co) => {
      const before = topLayer(id, co, id, flat)
      return applyMoves(before, parseAlg("R U R'"))
    })
    covers('wv', 27, signatures(all, wvSignature), [], wvSignature)
  })
})

it('ids and names are unique', () => {
  expect(new Set(ALL_CASES.map((c) => c.id)).size).toBe(ALL_CASES.length)
  expect(new Set(ALL_CASES.map((c) => c.name)).size).toBe(ALL_CASES.length)
  expect(ALL_CASES.length).toBe(214)
})
