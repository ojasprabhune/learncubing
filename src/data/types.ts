import type { F2LSlot } from '../cube/cases.ts'

export type SetId = 'pll' | 'oll' | 'f2l' | 'adv' | 'coll' | 'wv'

export interface CubeCase {
  /** Stable key used in saved progress. Never rename one. */
  id: string
  set: SetId
  name: string
  group: string
  /** The one algorithm taught first. For F2L it solves the front-right slot. */
  alg: string
  /** Other checked algorithms for the same case, to swap in. */
  alts: string[]
  /** F2L only: the same case in the other three slots. */
  slots?: Record<Exclude<F2LSlot, 'FR'>, string>
  /** One plain sentence on what you are looking at, when the name can't say it. */
  note?: string
}
