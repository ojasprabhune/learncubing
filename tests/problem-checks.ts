import { describe, expect, it } from 'vitest'
import { invertAlg, parseAlg } from '../src/cube/alg.ts'
import { F2L_SLOTS, type F2LSlot } from '../src/cube/cases.ts'
import { applyMoves, isSolved, sameState, SOLVED, stateBefore, upright } from '../src/cube/cube.ts'
import { isJustUndo } from '../src/cube/frames.ts'
import { signatureOf } from '../src/cube/verify.ts'
import { SETS, type CubeCase, type SetId } from '../src/data/index.ts'
import { buildProblem, layOut, setupFor, tableKey, unpackMoves, usualTurn, type Part, type SetupTable } from '../src/problems/problem.ts'
import data from '../src/data/setups.json'

const table = data.setups as unknown as SetupTable

const LETTER_TURNS = [[], ['U'], ['U2'], ["U'"]]

/**
 * Every way a case can come up: each slot, each starting turn of the top, each
 * finishing turn. Not a sample. For each one, take the setup the app will show,
 * do it on a solved cube, confirm the case is there, then do the algorithm and
 * confirm the cube is solved.
 */
export function everySingle(set: SetId) {
  describe(`every ${set} problem`, () => {
    it.each(SETS.find((s) => s.id === set)!.cases.map((c) => [c.name, c] as const))('%s', (_, c) => {
      const slots: F2LSlot[] = c.slots ? [...F2L_SLOTS] : ['FR']
      for (const slot of slots) {
        const part: Part = { caseId: c.id, slot }
        expect(table[tableKey(part)]?.length, 'run "npm run setups"').toBe(16)
        for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
          const laid = layOut({ seed: '', parts: [part] }, [a, b])
          // Find a seed that lands on this pair of turns, then go through the app's own path.
          let n = 0
          // A symmetric case is never lined up the long way round, so the app can't land on that one. Check its setup directly.
          if (usualTurn(part, LETTER_TURNS[a]).join() !== LETTER_TURNS[a].join()) { check(c, part, unpackMoves(table[tableKey(part)][a * 4 + b]), laid, `${c.id}/${slot}/${a}${b}`); continue }
          while (true) {
            const p = buildProblem({ seed: `s${n++}`, parts: [part] }, table)
            if (p.steps[0].align.join() !== LETTER_TURNS[a].join() || p.finish.join() !== LETTER_TURNS[b].join()) continue
            check(c, part, p.setup, laid, `${c.id}/${slot}/${a}${b}`)
            break
          }
        }
      }
    })
  })
}

/** The live solver, used for your own algorithms, must pass the same checks. */
export function solverSingles(share: number, of: number) {
  const all = SETS.flatMap((s) => s.cases).filter((_, i) => i % of === share)
  it.each(all.map((c) => [c.name, c] as const))('solved live: %s', (_, c) => {
    const part: Part = { caseId: c.id, alg: c.alts[0] ?? c.alg }
    const laid = layOut({ seed: c.id, parts: [part] })
    check(c, part, setupFor(laid.steps[0].start, laid.steps, c.id), laid, c.id)
  })
}

function check(c: CubeCase, part: Part, setup: string[], laid: ReturnType<typeof layOut>, name: string) {
  const [step] = laid.steps
  const made = applyMoves(SOLVED, setup)

  expect(sameState(made, step.start), `${name}: setup reaches the position`).toBe(true)
  expect(setup.every((m) => 'URFDLB'.includes(m[0])), `${name}: face turns only`).toBe(true)
  expect(isJustUndo(setup, step.moves), `${name}: not just the algorithm backwards`).toBe(false)
  expect(setup.length, `${name}: ${setup.join(' ')}`).toBeLessThanOrEqual(20)

  const alg = part.alg ?? (part.slot && part.slot !== 'FR' ? c.slots![part.slot] : c.alg)
  const want = signatureOf(c.set, c.group, stateBefore(invertAlg(parseAlg(alg))), part.slot)
  const aligned = applyMoves(made, step.align)
  expect(signatureOf(c.set, c.group, aligned, part.slot), `${name}: is ${c.name}`).toBe(want)

  const after = applyMoves(made, [...step.align, ...step.moves, ...laid.finish])
  expect(isSolved(after), `${name}: algorithm solves it`).toBe(true)
  expect(sameState(upright(after), SOLVED)).toBe(true)
}
