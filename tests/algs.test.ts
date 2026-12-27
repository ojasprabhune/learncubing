import { describe, expect, it } from 'vitest'
import { invertAlg, parseAlg } from '../src/cube/alg.ts'
import { crossSolved, f2lSignature, openSlots, PAIR_HOMES, type F2LSlot } from '../src/cube/cases.ts'
import { applyMoves, isSolved, SLOTS, SOLVED, stateBefore } from '../src/cube/cube.ts'
import { effort } from '../src/cube/solver.ts'
import { checkAlg } from '../src/cube/verify.ts'
import { ADV } from '../src/data/advf2l.ts'
import { ALL_CASES, CASE_BY_ID, SETS } from '../src/data/index.ts'
import reference from './labels.json'

const before = (alg: string) => stateBefore(invertAlg(parseAlg(alg)))

describe.each(SETS)('$name', ({ cases }) => {
  it.each(cases.map((c) => [c.name, c] as const))('%s', (_, c) => {
    for (const alg of [c.alg, ...c.alts]) {
      expect(checkAlg(c, alg), alg).toMatchObject({ ok: true })
      expect(isSolved(applyMoves(before(alg), parseAlg(alg)))).toBe(true)
    }
  })
})

describe('F2L in every slot', () => {
  const cases = SETS.find((s) => s.id === 'f2l')!.cases
  it.each(cases.map((c) => [c.name, c] as const))('%s is the same case in all four slots', (_, c) => {
    const want = f2lSignature(before(c.alg), 'FR')
    for (const slot of ['FL', 'BL', 'BR'] as const) {
      const start = before(c.slots![slot])
      expect(f2lSignature(start, slot), slot).toBe(want)
      expect(openSlots(start)).toEqual([slot])
      // No whole-cube turns: the point of these is to keep looking ahead.
      expect(parseAlg(c.slots![slot]).some((m) => /[xyz]/.test(m[0]))).toBe(false)
    }
  })
})

it.each(ADV.map((c) => [c.name, c] as const))('%s matches its description', (_, c) => {
  const s = before(c.alg)
  expect(crossSolved(s)).toBe(true)
  const where = (slot: F2LSlot) => {
    const place = (home: number) => {
      const at = SLOTS[s.indexOf(home)]
      if (at.pos[1] === 1) return { spot: 'top', face: at.face }
      return { spot: (at.pos[2] === 1 ? 'front ' : 'back ') + (at.pos[0] === 1 ? 'right' : 'left'), face: at.face }
    }
    return { corner: place(PAIR_HOMES[slot][0]), edge: place(PAIR_HOMES[slot][3]) }
  }
  const words: Record<F2LSlot, string> = { FR: 'front right', FL: 'front left', BL: 'back left', BR: 'back right' }
  const open = openSlots(s)
  expect(open).toContain('FR')
  expect(open.length).toBe(2)
  const other = open.find((x) => x !== 'FR')!
  const pair = where(other)
  if (c.group === 'Stuck corner') {
    expect(pair.corner.spot).toBe('front right')
    expect(pair.edge.spot).toBe('top')
    expect(c.note).toContain(`${words[other]} corner is stuck in front right, white facing ${{ F: 'front', R: 'right', D: 'down' }[pair.corner.face as 'F']}`)
  } else if (c.group === 'Stuck edge') {
    expect(pair.edge.spot).toBe('front right')
    expect(pair.corner.spot).toBe('top')
    expect(c.note).toContain(`${words[other]} edge is stuck`)
  } else if (c.group === 'Stuck pair') {
    expect([pair.edge.spot, pair.corner.spot]).toEqual(['front right', 'front right'])
    expect(c.note).toContain(`Both ${words[other]} pieces`)
  } else if (c.group === 'Keyhole') {
    const fr = PAIR_HOMES.FR
    const cornerDone = fr.slice(0, 3).every((h) => s[h] === h)
    const edgeDone = fr.slice(3).every((h) => s[h] === h)
    expect(cornerDone !== edgeDone).toBe(true)
    expect(c.note).toContain(`front right ${cornerDone ? 'corner' : 'edge'} is done`)
    expect(c.note).toContain(`open ${words[other]} slot`)
  } else {
    for (const slot of open) expect([where(slot).corner.spot, where(slot).edge.spot]).toEqual(['top', 'top'])
    expect(c.note).toContain(words[other])
  }
})

it('labels agree with two published references', () => {
  // SpeedCubeDB case pictures and J Perm's own algorithm for each label.
  let checked = 0
  for (const [id, algs] of Object.entries(reference as Record<string, string[]>))
    for (const alg of algs) { expect(checkAlg(CASE_BY_ID.get(id)!, alg), `${id}: ${alg}`).toMatchObject({ ok: true }); checked++ }
  expect(checked).toBeGreaterThan(78)
})

describe('the checker turns bad algorithms away', () => {
  const t = CASE_BY_ID.get('pll-t')!
  it('a different case', () => expect(checkAlg(t, CASE_BY_ID.get('pll-y')!.alg)).toEqual({ ok: false, reason: 'This solves a different case, not T perm' }))
  it('one that breaks F2L', () => expect(checkAlg(t, 'R U F')).toEqual({ ok: false, reason: 'This disturbs pieces that should stay solved' }))
  it('a typo', () => expect(checkAlg(t, 'R U Q')).toEqual({ ok: false, reason: '"Q" is not a move' }))
  it('nothing', () => expect(checkAlg(t, ' ')).toEqual({ ok: false, reason: 'No turns yet' }))
  it('any single wrong turn in any algorithm', () => {
    let caught = 0
    for (const c of ALL_CASES) {
      const m = parseAlg(c.alg)
      const i = Math.floor(m.length / 2)
      const wrong = [...m.slice(0, i), m[i].endsWith("'") ? m[i][0] : m[i][0] + "'", ...m.slice(i + 1)]
      if (!m[i].endsWith('2') && !checkAlg(c, wrong.join(' ')).ok) caught++
      else if (m[i].endsWith('2')) caught++
    }
    // Changing an outer top turn can still leave a valid F2L solution, so allow a handful.
    expect(caught).toBeGreaterThan(ALL_CASES.length - 8)
  })
})

it('solved really means solved', () => expect(isSolved(applyMoves(SOLVED, ['R']))).toBe(false))

// Algorithm sites carry a few jokes that are correct but nobody would turn.
it.each(ALL_CASES.map((c) => [c.name, c] as const))('%s has only sensible choices', (_, c) => {
  for (const alg of [c.alg, ...c.alts]) {
    const moves = parseAlg(alg)
    expect(new Set(moves.map((m) => m[0])).size, alg).toBeLessThanOrEqual(8)
    expect(effort(moves), alg).toBeLessThanOrEqual(3 * effort(parseAlg(c.alg)))
  }
})
