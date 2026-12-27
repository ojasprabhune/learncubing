import type { F2LSlot } from '../cube/cases.ts'
import { CASE_BY_ID } from '../data/index.ts'
import type { Part } from './problem.ts'
import { pickOne } from './random.ts'

/** Cases available to fill the rest of a chain, by what they do. */
export interface Pool { f2l: string[]; oll: string[]; pll: string[] }

const EDGES_ONLY = ['pll-ua', 'pll-ub', 'pll-h', 'pll-z']

/**
 * Surround one case with the steps that come before and after it in a solve:
 * an F2L pair, then OLL, then PLL. A step with nothing learned yet is left out.
 */
export function chainAround(part: Part, pool: Pool, random: () => number, slots: readonly F2LSlot[] = ['FR']): Part[] {
  const { set } = CASE_BY_ID.get(part.caseId)!
  const some = (ids: string[]): Part[] => (ids.length ? [{ caseId: pickOne(ids, random) }] : [])
  const f2l = () => some(pool.f2l).map((p) => (CASE_BY_ID.get(p.caseId)!.set === 'f2l' ? { ...p, slot: pickOne(slots, random) } : p))
  const edges = () => some(pool.pll.filter((id) => EDGES_ONLY.includes(id)))
  switch (set) {
    case 'f2l':
    case 'adv': return [part, ...some(pool.oll), ...some(pool.pll)]
    case 'oll': return [...f2l(), part, ...some(pool.pll)]
    case 'pll': return [...f2l(), ...some(pool.oll), part]
    // COLL places the corners too, so only the edges can be left.
    case 'coll': return [...f2l(), part, ...edges()]
    // Winter Variation finishes the last pair and OLL together.
    case 'wv': return [part, ...some(pool.pll)]
  }
}
