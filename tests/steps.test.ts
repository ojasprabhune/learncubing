import { expect, it } from 'vitest'
import { parseAlg } from '../src/cube/alg.ts'
import { applyMoves, sameState, SOLVED } from '../src/cube/cube.ts'
import { ALL_CASES } from '../src/data/index.ts'
import { layOut, stepMoves, usualTurn } from '../src/problems/problem.ts'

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

it('lines symmetric cases up the same way every time', () => {
  const turns = (caseId: string) => [[], ['U'], ['U2'], ["U'"]].map((t) => usualTurn({ caseId }, t).join() || '-').join(' ')
  // The same from front and back.
  for (const id of ['oll-21', 'oll-57', 'oll-45', 'pll-z', 'pll-e']) expect([id, turns(id)]).toEqual([id, id === 'oll-45' ? "- U U2 U'" : '- U - U'])
  // The same from every side.
  for (const id of ['oll-20', 'pll-h', 'pll-na', 'pll-nb']) expect([id, turns(id)]).toEqual([id, '- - - -'])
  expect(turns('oll-27')).toBe("- U U2 U'")
  expect(turns('pll-t')).toBe("- U U2 U'")
  // In a whole problem too, and nobody is asked for a pointless U2 or U'.
  const seen = new Set<string>()
  for (let n = 0; n < 80; n++) seen.add(layOut({ seed: `s${n}`, parts: [{ caseId: 'f2l-6' }, { caseId: 'oll-21' }, { caseId: 'pll-ja' }] }).steps[1].align.join() || '-')
  expect([...seen].sort()).toEqual(['-', 'U'])
})
