import { describe, expect, it } from 'vitest'
import { applyMoves, isSolved, sameState, SOLVED, upright } from '../src/cube/cube.ts'
import { signatureOf } from '../src/cube/verify.ts'
import { stateBefore } from '../src/cube/cube.ts'
import { invertAlg } from '../src/cube/alg.ts'
import { CASE_BY_ID, SETS } from '../src/data/index.ts'
import { chainAround } from '../src/problems/chain.ts'
import { algFor, buildProblem, layOut } from '../src/problems/problem.ts'
import { seeded } from '../src/problems/random.ts'

const pool = { f2l: ids('f2l'), oll: ids('oll'), pll: ids('pll') }
function ids(set: string) { return SETS.find((s) => s.id === set)!.cases.map((c) => c.id) }

describe.each(SETS)('chains around $name', ({ cases }) => {
  it.each(cases.map((c) => [c.name, c] as const))('%s: 200 random chains', (_, c) => {
    for (let n = 0; n < 200; n++) {
      const seed = `${c.id}#${n}`
      const parts = chainAround({ caseId: c.id }, pool, seeded(seed))
      expect(parts.some((p) => p.caseId === c.id)).toBe(true)
      const laid = layOut({ seed, parts })
      for (const step of laid.steps) {
        const k = CASE_BY_ID.get(step.caseId)!
        const now = upright(applyMoves(step.start, step.align))
        const seen = signatureOf(k.set, k.group, now, step.slot)
        const want = signatureOf(k.set, k.group, stateBefore(invertAlg(algFor(step))), step.slot)
        // Advanced cases only fix the stuck pair, so compare just that.
        if (k.set !== 'adv' || k.group.startsWith('Stuck')) expect(seen, `${seed} ${k.name}`).toBe(want)
      }
      const last = laid.steps.at(-1)!
      expect(isSolved(applyMoves(last.start, [...last.align, ...last.moves, ...laid.finish]))).toBe(true)
    }
  })
})

it('full chains get a real setup from a solved cube', () => {
  const random = seeded('sample')
  for (const { cases } of SETS) for (let n = 0; n < 4; n++) {
    const c = cases[Math.floor(random() * cases.length)]
    const p = buildProblem({ seed: `full${n}${c.id}`, parts: chainAround({ caseId: c.id }, pool, random) })
    expect(sameState(applyMoves(SOLVED, p.setup), p.steps[0].start)).toBe(true)
    expect(p.setup.length).toBeLessThanOrEqual(22)
  }
})
