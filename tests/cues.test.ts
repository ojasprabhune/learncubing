import { describe, expect, it } from 'vitest'
import { pllCue, rowOf, swaps } from '../src/course/cue.ts'
import { parseAlg } from '../src/cube/alg.ts'
import { chunk } from '../src/cube/chunks.ts'
import { applyMoves, sameState, SLOTS } from '../src/cube/cube.ts'
import { ALL_CASES, CASE_BY_ID } from '../src/data/index.ts'
import { caseState, flashState } from '../src/view/mask.ts'

const plls = ALL_CASES.filter((c) => c.set === 'pll')
const shown = (alg: string) => chunk(parseAlg(alg)).map((g) => g.join(' ')).join(' | ')

describe('algorithms in pieces', () => {
  it('never adds, drops or reorders a turn', () => {
    let n = 0
    for (const c of ALL_CASES) for (const alg of [c.alg, ...(c.alts ?? []), ...Object.values(c.slots ?? {})]) {
      const groups = chunk(parseAlg(alg))
      expect(groups.flat(), `${c.id} ${alg}`).toEqual(parseAlg(alg))
      for (const g of groups) { expect(g.length).toBeGreaterThan(0); expect(g.length, `${c.id} ${shown(alg)}`).toBeLessThanOrEqual(7) }
      n++
    }
    expect(n).toBeGreaterThan(800)
  })
  it('splits familiar ones the way people teach them', () => {
    expect(shown("R U R' U' R' F R2 U' R' U' R U R' F'")).toBe("R U R' U' | R' F R2 U' R' | U' | R U R' F'")
    expect(shown("F R U R' U' F'")).toBe("F | R U R' U' | F'")
    expect(shown("R U R' U R U2 R'")).toBe("R U R' U | R U2 R'")
    expect(shown("R U R' U' R' F R F'")).toBe("R U R' U' | R' F R F'")
  })
})

describe('what to look for', () => {
  it('tells all 21 PLLs apart', () => expect(new Set(plls.map((c) => pllCue(c))).size).toBe(21))

  // Known facts about each case, from any PLL chart, however it's held.
  const lights: Record<string, number> = { h: 4, z: 4, ua: 3, ub: 3, aa: 1, ab: 1, t: 1, ra: 1, rb: 1, ga: 1, gb: 1, gc: 1, gd: 1, ja: 0, jb: 0, f: 0, v: 0, y: 0, e: 0, na: 0, nb: 0 }
  const bars: Record<string, number> = { ua: 1, ub: 1, ja: 1, jb: 1, f: 1 }
  it('matches the known pattern, for every algorithm you can pick', () => {
    for (const c of plls) for (const alg of [c.alg, ...(c.alts ?? [])]) {
      const key = c.id.slice(4)
      const state = caseState(c, 'FR', alg)
      const rows = (['F', 'R', 'B', 'L'] as const).map((s) => rowOf(state, s))
      const isBar = (r: string[]) => r[0] === r[1] && r[1] === r[2]
      expect(rows.filter(isBar).length, c.id).toBe(bars[key] ?? 0)
      expect(rows.filter((r) => r[0] === r[2] && !isBar(r)).length, c.id).toBe(lights[key])
      const cue = pllCue(c, alg)
      expect(/[Hh]eadlights (?!and)/.test(cue), cue).toBe(lights[key] > 0)
      expect(cue.startsWith('Solved bar'), cue).toBe((bars[key] ?? 0) > 0)
    }
  })

  it('sends the U perm edge the right way, whichever way the algorithm is held', () => {
    const at = { 'in front': 'F', 'on the right': 'R', 'in back': 'B', 'on the left': 'L' } as const
    let n = 0
    for (const id of ['pll-ua', 'pll-ub']) for (const alg of [CASE_BY_ID.get(id)!.alg, ...(CASE_BY_ID.get(id)!.alts ?? [])]) {
      const c = CASE_BY_ID.get(id)!
      const [, from, to] = /middle piece (.*) belongs (.*)\.$/.exec(pllCue(c, alg))!
      // Follow the piece itself rather than its colors.
      const edge = (side: string) => SLOTS.findIndex((s) => s.face === 'U' && s.pos[0] === (({ L: -1, R: 1 } as Record<string, number>)[side] ?? 0) && s.pos[2] === (({ F: 1, B: -1 } as Record<string, number>)[side] ?? 0))
      const arrow = swaps(caseState(c, 'FR', alg)).find((s) => s.from === edge(at[from as keyof typeof at]))!
      expect(arrow.to, `${id} ${alg}`).toBe(edge(at[to as keyof typeof at]))
      n++
    }
    expect(n).toBeGreaterThan(4)
  })

  it('draws two swaps, one cycle, or two cycles, and following them solves the top', () => {
    const cycles: Record<string, number> = { aa: 3, ab: 3, ua: 3, ub: 3, ga: 6, gb: 6, gc: 6, gd: 6 }
    for (const c of plls) for (const alg of [c.alg, ...(c.alts ?? [])]) {
      const found = swaps(caseState(c, 'FR', alg))
      const many = cycles[c.id.slice(4)]
      expect(found.map((s) => s.both), `${c.id} ${alg}`).toEqual(many ? Array(many).fill(false) : [true, true])
      // Corners only go to corners, and edges to edges.
      const corner = (i: number) => SLOTS[i].pos.every((v) => v !== 0)
      for (const s of found) expect(corner(s.from)).toBe(corner(s.to))
      const move = new Map(found.flatMap((s) => (s.both ? [[s.from, s.to], [s.to, s.from]] : [[s.from, s.to]])))
      expect(new Set(move.values())).toEqual(new Set(move.keys()))
    }
  })
})

it('a case to recognize is that case, seen from any side', () => {
  for (const c of ALL_CASES.filter((x) => x.set === 'pll' || x.set === 'oll')) for (let top = 0; top < 4; top++) for (let side = 0; side < 4; side++) {
    const turnBack = [['', "y'", 'y2', 'y'][side], ['', "U'", 'U2', 'U'][top]].filter(Boolean)
    const back = applyMoves(flashState(c, { top, side }), turnBack)
    expect(sameState(back, caseState(c)), `${c.id} ${top} ${side}`).toBe(true)
  }
})
