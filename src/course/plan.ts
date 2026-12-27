// The order things are taught in. Each unit pairs a last-layer case with an F2L
// case, so both improve together. Common and easy cases come first.
import type { F2LSlot } from '../cube/cases.ts'
import { ALL_CASES, CASE_BY_ID } from '../data/index.ts'
import { averageOf, inReview, type Progress } from './progress.ts'

const list = (prefix: string, ids: string) => ids.trim().split(/\s+/).map((x) => `${prefix}-${x}`)

const PLL = list('pll', 't jb ua ub ja y h z aa ab f rb ra gc ga gd gb v e na nb')

// Shapes you can recognise at a glance first, dots last.
const OLL_EARLY = list('oll', '27 26 21 22 24 23 25 45 33 44 43 32 31 51 48 47 57 28 37 35 9 10')
const OLL_LATE = list('oll', '5 6 7 8 11 12 46 34 38 36 49 50 53 54 52 55 56 41 42 29 30 13 14 15 16 39 40 2 1 3 4 17 19 18 20')

const F2L_FIRST = list('f2l', '4 3 1 2 5 6 7 8 10 9 11 12 15 16')
const F2L_REST = list('f2l', '14 13 17 18 19 20 21 22 23 24 33 34 31 32 35 36 27 28 29 30 25 26 39 38 40 41 37')
const ADV = list('adv', '1 2 3 4 5 6 key-1 key-2 key-3 key-4 10 11 12 13 14 15 7 8 9 16 17 18 19 20 21 pseudo-1 pseudo-2 pseudo-3')

export interface Stage { id: number; name: string; about: string; cases: string[] }

/** Deal two tracks into one, keeping each in order and spread evenly. */
function braid(a: string[], b: string[]): string[] {
  const out: string[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (j >= b.length || (i < a.length && i / a.length <= j / b.length)) out.push(a[i++])
    else out.push(b[j++])
  }
  return out
}

const ofSet = (set: string) => ALL_CASES.filter((c) => c.set === set).map((c) => c.id)

export const STAGES: Stage[] = [
  { id: 1, name: 'PLL and first pairs', about: 'All 21 PLL, and the F2L cases you meet most.', cases: braid(PLL, F2L_FIRST) },
  { id: 2, name: 'OLL shapes and the rest of F2L', about: 'The easiest OLL shapes, and every F2L case.', cases: braid(OLL_EARLY, F2L_REST) },
  { id: 3, name: 'All OLL and advanced F2L', about: 'The last OLL cases, stuck pieces, keyhole and pseudo-slot. F2L into the back slots.', cases: braid(OLL_LATE, ADV) },
  { id: 4, name: 'COLL and Winter Variation', about: 'Opens when you average 15 seconds.', cases: braid(ofSet('coll'), ofSet('wv')) },
]

export const STAGE_OF = new Map(STAGES.flatMap((s) => s.cases.map((id) => [id, s.id] as const)))

const UNLOCK_MS = 15_000
export const bonusOpen = (p: Progress) => p.settings.bonus === true || (averageOf(p.solves, 12) ?? Infinity) < UNLOCK_MS

export const stageOpen = (p: Progress, id: number) => id < 4 || bonusOpen(p)

/** The next cases to teach, in order, skipping anything known or learned. */
export function nextNew(p: Progress, count: number): string[] {
  const out: string[] = []
  for (const s of STAGES) {
    if (!stageOpen(p, s.id)) continue
    for (const id of s.cases) {
      if (inReview(p.cases.get(id))) continue
      out.push(id)
      if (out.length >= count) return out
    }
  }
  return out
}

/** The stage you're working in: the first with something left. */
export function currentStage(p: Progress): Stage {
  return STAGES.find((s) => s.cases.some((id) => !inReview(p.cases.get(id)))) ?? STAGES[STAGES.length - 1]
}

/** Front right to start with, the front two slots in stage 2, all four from stage 3. */
export function slotsFor(p: Progress): F2LSlot[] {
  const stage = currentStage(p).id
  return stage <= 1 ? ['FR'] : stage === 2 ? ['FR', 'FL'] : ['FR', 'FL', 'BL', 'BR']
}

export const caseName = (id: string) => CASE_BY_ID.get(id)?.name ?? id
