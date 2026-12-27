import { expect, it } from 'vitest'
import { F2L_SLOTS } from '../src/cube/cases.ts'
import data from '../src/data/setups.json'
import { ALL_CASES } from '../src/data/index.ts'
import { algFor, tableKey } from '../src/problems/problem.ts'

it('the setup table is up to date with the algorithms', () => {
  const want = Object.fromEntries(ALL_CASES.flatMap((c) => (c.slots ? F2L_SLOTS.map((slot) => ({ caseId: c.id, slot })) : [{ caseId: c.id }])).map((p) => [tableKey(p), algFor(p).join(' ')]))
  expect(data.algs, 'run "npm run setups"').toEqual(want)
  expect(Object.keys(data.setups).sort()).toEqual(Object.keys(want).sort())
})
