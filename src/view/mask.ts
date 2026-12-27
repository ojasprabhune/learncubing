import { invertAlg, parseAlg } from '../cube/alg.ts'
import { F2L_SLOTS, openSlots, PAIR_HOMES, pieceSlots, type F2LSlot } from '../cube/cases.ts'
import { applyMoves, SLOTS, stateBefore, type State } from '../cube/cube.ts'
import type { CubeCase } from '../data/index.ts'

const all = [...SLOTS.keys()]
const LOWER = all.filter((i) => SLOTS[i].pos[1] < 1)
const TOP = all.filter((i) => SLOTS[i].pos[1] === 1)
const CROSS = LOWER.filter((i) => { const p = SLOTS[i].pos; return Math.abs(p[0]) + Math.abs(p[1]) + Math.abs(p[2]) === 1 || (p[1] === -1 && Math.abs(p[0]) + Math.abs(p[2]) === 1) })
const TOP_CENTER = pieceSlots([0, 1, 0])
const isCorner = (i: number) => SLOTS[i].pos.every((v) => v !== 0)

export const caseState = (c: CubeCase, slot: F2LSlot = 'FR', alg?: string): State =>
  stateBefore(invertAlg(parseAlg(alg ?? (slot === 'FR' ? c.alg : c.slots![slot]))))

/** A case as it might turn up mid-solve: the top turned some amount, seen from some side. */
export const flashState = (c: CubeCase, { top, side }: { top: number; side: number }): State =>
  applyMoves(caseState(c), [...['', 'U', 'U2', "U'"].slice(top, top + 1), ...['', 'y', 'y2', "y'"].slice(side, side + 1)].filter(Boolean))

/** The stickers that matter for recognising a case, by home slot. The rest are drawn gray. */
export function stickersFor(c: CubeCase, state: State): Set<number> | undefined {
  const up = TOP.filter((i) => SLOTS[i].face === 'U')
  switch (c.set) {
    case 'pll': return undefined
    case 'oll': return new Set([...LOWER, ...up])
    case 'coll': return new Set([...LOWER, ...up, ...TOP.filter(isCorner)])
    case 'wv': return new Set([...LOWER, ...up])
    case 'f2l': return new Set([...LOWER, ...TOP_CENTER])
    case 'adv': {
      const open = openSlots(state)
      // With a stuck piece, only that pair matters. Whatever belongs in front right comes later.
      const hide = c.group.startsWith('Stuck') ? ['FR'] : []
      const pairs = F2L_SLOTS.filter((s) => !hide.includes(s) || !open.includes(s))
      return new Set([...CROSS, ...TOP_CENTER, ...pairs.flatMap((s) => PAIR_HOMES[s])])
    }
  }
}
