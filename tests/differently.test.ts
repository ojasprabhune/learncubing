import { describe, expect, it } from 'vitest'
import { parseAlg } from '../src/cube/alg.ts'
import { applyMoves, isSolved, sameState, upright } from '../src/cube/cube.ts'
import { signatureOf } from '../src/cube/verify.ts'
import { stateBefore } from '../src/cube/cube.ts'
import { invertAlg } from '../src/cube/alg.ts'
import { CASE_BY_ID, SETS } from '../src/data/index.ts'
import { chainAround } from '../src/problems/chain.ts'
import { didDifferently } from '../src/problems/differently.ts'
import { layOut, type Part } from '../src/problems/problem.ts'
import { seeded } from '../src/problems/random.ts'

const ids = (set: string) => SETS.find((s) => s.id === set)!.cases.map((c) => c.id)
const pool = { f2l: ids('f2l'), oll: ids('oll'), pll: ids('pll') }
const same = (p: Part) => p

describe.each(SETS.filter((s) => s.id !== 'adv'))('doing a $name step another way', ({ cases }) => {
  it.each(cases.map((c) => [c.name, c] as const))('%s', (_, c) => {
    for (let n = 0; n < 6; n++) {
      const seed = `${c.id}~${n}`
      const laid = layOut({ seed, parts: chainAround({ caseId: c.id }, pool, seeded(seed)) })
      laid.steps.forEach((step, i) => {
        const k = CASE_BY_ID.get(step.caseId)!
        for (const text of [k.alg, ...(k.alts ?? [])]) {
          const r = didDifferently(laid, i, text, same)
          expect(r.ok, `${seed} ${k.name}: ${text}`).toBe(true)
          if (!r.ok) continue
          expect(r.ways.length).toBeGreaterThan(0)
          for (const w of r.ways) {
            expect(sameState(w.steps[i].start, step.start)).toBe(true)
            // Follow it on the cube: each step is the case it says it is, and it all ends solved.
            let at = w.steps[0].start
            w.steps.forEach((s, j) => {
              expect(sameState(at, s.start)).toBe(true)
              const q = CASE_BY_ID.get(s.caseId)!
              if (j > i) expect(signatureOf(q.set, q.group, upright(at))).toBe(signatureOf(q.set, q.group, upright(stateBefore(invertAlg(parseAlg(q.alg))))))
              at = applyMoves(at, [...s.align, ...s.moves])
            })
            expect(isSolved(applyMoves(at, w.finish)), `${seed} ${text}`).toBe(true)
          }
          // The way it was planned is always one of them.
          if (text === k.alg) expect(r.ways.map((w) => w.steps.map((s) => s.caseId).join())).toContain(laid.steps.map((s) => s.caseId).join())
        }
      })
    }
  })
})

it('says no to what does not work, in plain words', () => {
  const laid = layOut({ seed: 'no', parts: [{ caseId: 'f2l-5' }, { caseId: 'oll-27' }, { caseId: 'pll-t' }] })
  expect(didDifferently(laid, 0, "R U R' U'", same)).toMatchObject({ ok: false, reason: expect.stringContaining('finish the pair') })
  expect(didDifferently(laid, 1, "F R U R' U' F'", same)).toMatchObject({ ok: false, reason: expect.stringContaining('top yellow') })
  expect(didDifferently(laid, 2, 'U', same).ok).toBe(false)
  expect(didDifferently(laid, 0, 'hello', same)).toMatchObject({ ok: false, reason: expect.stringContaining('is not a move') })
})

it('a symmetric OLL done from the other side asks which case came next', () => {
  // H: looks the same after a half turn.
  let split = 0
  for (let n = 0; n < 20; n++) {
    const laid = layOut({ seed: `h${n}`, parts: [{ caseId: 'oll-21' }, { caseId: pool.pll[n] }] })
    const r = didDifferently(laid, 0, CASE_BY_ID.get('oll-21')!.alg, same)
    if (r.ok && r.ways.length > 1) split++
  }
  expect(split).toBeGreaterThan(5)
})
