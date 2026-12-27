import { ADV } from './advf2l.ts'
import { COLL } from './coll.ts'
import { F2L } from './f2l.ts'
import { OLL } from './oll.ts'
import { PLL } from './pll.ts'
import type { CubeCase, SetId } from './types.ts'
import { WV } from './wv.ts'

export type { CubeCase, SetId } from './types.ts'

export const SETS: { id: SetId; name: string; full: string; cases: CubeCase[] }[] = [
  { id: 'pll', name: 'PLL', full: 'Permute the last layer', cases: PLL },
  { id: 'oll', name: 'OLL', full: 'Orient the last layer', cases: OLL },
  { id: 'f2l', name: 'F2L', full: 'First two layers', cases: F2L },
  { id: 'adv', name: 'Advanced F2L', full: 'Stuck pieces, keyhole, pseudo-slot', cases: ADV },
  { id: 'coll', name: 'COLL', full: 'Orient and place corners together', cases: COLL },
  { id: 'wv', name: 'Winter Variation', full: 'Skip OLL on the last pair', cases: WV },
]

export const ALL_CASES: CubeCase[] = SETS.flatMap((s) => s.cases)
export const CASE_BY_ID = new Map(ALL_CASES.map((c) => [c.id, c]))
