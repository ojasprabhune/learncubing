import { expect, it } from 'vitest'
import { parseAlg } from '../src/cube/alg.ts'
import { applyMoves, sameState, SOLVED } from '../src/cube/cube.ts'
import { ALL_CASES } from '../src/data/index.ts'
import { stepMoves } from '../src/problems/problem.ts'

it('a shown solution never turns the top twice to begin, and still does the same thing', () => {
  for (const c of ALL_CASES) for (const alg of [c.alg, ...(c.alts ?? []), ...Object.values(c.slots ?? {})]) for (const align of [[], ['U'], ['U2'], ["U'"]]) {
    const moves = parseAlg(alg)
    const shown = stepMoves({ align, moves })
    const flat = shown.flat()
    expect(shown.every((g) => g.length > 0)).toBe(true)
    expect(flat[0][0] === 'U' && flat[1][0] === 'U', `${c.id}: ${flat.join(' ')}`).toBe(false)
    expect(sameState(applyMoves(SOLVED, flat), applyMoves(SOLVED, [...align, ...moves])), `${c.id}: ${flat.join(' ')}`).toBe(true)
  }
  expect(stepMoves({ align: ['U'], moves: parseAlg("U' R U R' U2 R U' R'") }).flat().join(' ')).toBe("R U R' U2 R U' R'")
})
