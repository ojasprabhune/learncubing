import type { F2LSlot } from '../cube/cases.ts'
import { CASE_BY_ID } from '../data/index.ts'
import { chainAround, type Pool } from '../problems/chain.ts'
import type { Part, ProblemSpec } from '../problems/problem.ts'
import { pickOne, seeded, shuffled } from '../problems/random.ts'
import { nextNew, slotsFor } from './plan.ts'
import { algKey, dayOf, dueCases, inReview, recent, type Progress } from './progress.ts'

export type Mode = 'lesson' | 'review'

/** Use your algorithm if you swapped it, in the slot being practised. */
export function withYourAlg(p: Progress, part: Part): Part {
  const alg = p.algs.get(algKey(part.caseId, part.slot))
  return alg ? { ...part, alg } : part
}

/** Cases you've learned, grouped for building chains. */
export function learnedPool(p: Progress, also: string[] = []): Pool {
  const have = [...new Set([...[...p.cases].filter(([id, c]) => inReview(c) && CASE_BY_ID.has(id)).map(([id]) => id), ...also])]
  const of = (...sets: string[]) => have.filter((id) => sets.includes(CASE_BY_ID.get(id)!.set))
  return { f2l: of('f2l'), oll: of('oll'), pll: of('pll') }
}

/**
 * Weaker cases come up more. Weight falls as a case gets more stable, and a
 * recent miss pushes it back up.
 */
function pickWeighted(p: Progress, ids: string[], random: () => number): string {
  const weight = (id: string) => {
    const c = p.cases.get(id)
    return (c?.lastRating === 'forgot' ? 4 : c?.lastRating === 'slow' ? 2 : 1) / Math.sqrt(1 + (c?.card?.stability ?? 0) / 4)
  }
  let at = random() * ids.reduce((sum, id) => sum + weight(id), 0)
  for (const id of ids) if ((at -= weight(id)) <= 0) return id
  return ids[ids.length - 1]
}

const slotted = (id: string, slots: readonly F2LSlot[], random: () => number): Part =>
  CASE_BY_ID.get(id)!.set === 'f2l' ? { caseId: id, slot: pickOne(slots, random) } : { caseId: id }

/**
 * Practice problems for one case. Five of the case alone, four that mix in
 * older cases, three chained like a real solve. `page` 0 is the lesson; higher
 * pages are "more problems" and carry on without repeating.
 */
export function lessonProblems(p: Progress, caseId: string, page = 0): ProblemSpec[] {
  const seed = `${caseId}/p${page}`
  const random = seeded(seed)
  const slots = slotsFor(p)
  const pool = learnedPool(p)
  const older = Object.values(pool).flat().concat([...p.cases].filter(([id, c]) => inReview(c) && ['adv', 'coll', 'wv'].includes(CASE_BY_ID.get(id)?.set ?? '')).map(([id]) => id)).filter((id) => id !== caseId)
  const own = (): Part => slotted(caseId, slots, random)
  const single = Array.from({ length: 5 }, () => [own()])
  // With nothing older to mix in yet, these fall back to the new case.
  const mixed = Array.from({ length: 4 }, (_, i) => [i === 1 || !older.length ? own() : slotted(pickWeighted(p, older, random), slots, random)])
  const chained = Array.from({ length: 3 }, () => chainAround(own(), pool, random, slots))
  return [...single, ...mixed, ...chained].map((parts, i) => ({ seed: `${seed}/${i}`, parts: parts.map((x) => withYourAlg(p, x)) }))
}

/** One problem for each due case, longest overdue first, then shuffled in small groups so sets mix. */
export function reviewProblems(p: Progress, now: number, limit = 12): ProblemSpec[] {
  const seed = `review/${dayOf(now)}/${p.days.size}`
  const random = seeded(seed)
  const slots = slotsFor(p)
  return shuffled(dueCases(p, now).slice(0, limit), random).map((id, i) => ({ seed: `${seed}/${i}/${id}`, parts: [withYourAlg(p, slotted(id, slots, random))] }))
}

/** One case to recognize: a random turn of the top, seen from a random side. */
export interface Flash { caseId: string; top: number; side: number }
export const ROUND = 10
/** Fewer than this and there's nothing to tell apart. */
const ENOUGH = 4

/** The PLL and OLL cases you know. Those are the ones a solve gives you a second to recognize. */
const spottable = (p: Progress) => { const { pll, oll } = learnedPool(p); return [...pll, ...oll] }

/** Ten cases, starting from the ones you missed, never saw, or took longest over. */
export function recognitionRound(p: Progress, seed: string): Flash[] {
  const random = seeded(`recognize/${seed}`)
  const have = spottable(p)
  const ids = have.length >= ENOUGH ? have : [...CASE_BY_ID.values()].filter((c) => c.set === 'pll').map((c) => c.id)
  const need = (id: string) => {
    const c = p.cases.get(id)
    return (c?.unspotted ? 3 : 0) + (c?.spotted.length ? Math.min(2, recent(c.spotted)! / 1500) : 2) + random() * 1.5
  }
  const picked = ids.map((id) => [need(id), id] as const).sort((x, y) => y[0] - x[0]).slice(0, ROUND)
  return shuffled(picked.map(([, id]) => id), random).map((caseId) => ({ caseId, top: Math.floor(random() * 4), side: Math.floor(random() * 4) }))
}

export interface Today {
  due: string[]
  /** Finished their lesson today. */
  learned: string[]
  fresh: string[]
  /** Null until you know enough cases to tell apart. */
  recognize: 'todo' | 'done' | null
  /** How many cases a round has. */
  round: number
}

/** What a 15 to 20 minute session holds today. */
export function today(p: Progress, now: number): Today {
  const due = dueCases(p, now)
  // A heavy review day gets one new case instead of two.
  const learned = [...p.cases].filter(([, c]) => c.learnedAt && dayOf(c.learnedAt) === dayOf(now)).map(([id]) => id)
  const count = Math.max(0, (due.length > 14 ? 1 : 2) - learned.length)
  const spot = spottable(p)
  // A case learned since the round doesn't open it again.
  const before = spot.filter((id) => !learned.includes(id)).length
  const recognize = spot.length < ENOUGH ? null : (p.recognized.get(dayOf(now)) ?? 0) >= Math.min(ROUND, Math.max(ENOUGH, before)) ? 'done' : 'todo'
  return { due, learned, fresh: nextNew(p, count), recognize, round: Math.min(ROUND, spot.length) }
}
