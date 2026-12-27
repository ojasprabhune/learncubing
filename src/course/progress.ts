import { createEmptyCard, fsrs, Rating as Grade, type Card } from 'ts-fsrs'
import type { F2LSlot } from '../cube/cases.ts'
import { CASE_BY_ID } from '../data/index.ts'
import type { LogEvent, Rating } from '../store/events.ts'

export interface CaseProgress {
  known: boolean
  learned: boolean
  learnedAt?: number
  card: Card | null
  /** Newest last. */
  times: number[]
  attempts: number
  misses: number
  lastRating?: Rating
  /** How long it took to recognize, newest last. */
  spotted: number[]
  /** Didn't recognize it last time. */
  unspotted?: boolean
}

export interface Solve { id: string; at: number; ms: number; scramble: string; splits?: number[]; penalty?: 2 | 'dnf' }

export interface Progress {
  cases: Map<string, CaseProgress>
  algs: Map<string, string>
  solves: Solve[]
  /** How many cases you were shown to recognize each day. */
  recognized: Map<string, number>
  settings: Record<string, unknown>
  days: Set<string>
}

const scheduler = fsrs({ request_retention: 0.9, enable_fuzz: false, enable_short_term: false })
const GRADE = { got: Grade.Good, slow: Grade.Hard, forgot: Grade.Again } as const

export const algKey = (caseId: string, slot?: F2LSlot) => (slot && slot !== 'FR' ? `${caseId}/${slot}` : caseId)
export const dayOf = (at: number) => new Date(at).toLocaleDateString('en-CA')

const blank = (): CaseProgress => ({ known: false, learned: false, card: null, times: [], attempts: 0, misses: 0, spotted: [] })

export const emptyProgress = (): Progress => ({ cases: new Map(), algs: new Map(), solves: [], recognized: new Map(), settings: {}, days: new Set() })

/** Fold one event in. */
export function apply(p: Progress, e: LogEvent): void {
  const at = (id: string) => {
    let c = p.cases.get(id)
    if (!c) p.cases.set(id, (c = blank()))
    return c
  }
  switch (e.type) {
    case 'known': {
      const c = at(e.caseId)
      c.known = e.known
      // Trust the tick, but check it soon: known cases get a first review within days.
      if (e.known && !c.card) c.card = scheduler.next(createEmptyCard(new Date(e.at)), new Date(e.at), Grade.Hard).card
      break
    }
    case 'learned': { const c = at(e.caseId); if (!c.learned) c.learnedAt = e.at; c.learned = true; break }
    case 'attempt': {
      const c = at(e.caseId)
      c.attempts++
      c.lastRating = e.rating
      if (e.rating === 'forgot') c.misses++
      else if (e.ms) c.times.push(e.ms)
      c.card = gradeOnce(c.card, e.at, e.rating)
      p.days.add(dayOf(e.at))
      break
    }
    case 'alg': {
      const k = algKey(e.caseId, e.slot)
      if (e.alg) p.algs.set(k, e.alg)
      else p.algs.delete(k)
      break
    }
    case 'solve': p.solves.push({ id: e.id, at: e.at, ms: e.ms, scramble: e.scramble, splits: e.splits, penalty: e.penalty }); p.days.add(dayOf(e.at)); break
    case 'recognize': {
      const c = at(e.caseId)
      if (e.known) c.spotted.push(e.ms)
      c.unspotted = !e.known
      // Not knowing it on sight means it needs a review now, whatever the schedule says.
      if (!e.known && c.card && c.card.due.getTime() > e.at) c.card = { ...c.card, due: new Date(e.at) }
      p.recognized.set(dayOf(e.at), (p.recognized.get(dayOf(e.at)) ?? 0) + 1)
      p.days.add(dayOf(e.at))
      break
    }
    case 'setting': p.settings[e.key] = e.value; break
  }
}

/** Work out where you are from everything you've done. */
export function replay(events: readonly LogEvent[]): Progress {
  const p = emptyProgress()
  const removed = new Set(events.flatMap((e) => (e.type === 'remove' ? [e.target] : [])))
  for (const e of events) if (!removed.has(e.id)) apply(p, e)
  return p
}

/**
 * Several tries on the same day count as one review. Repeating a case ten times
 * in a lesson shows it's fresh, not that you'll remember it next month. A miss
 * always counts.
 */
function gradeOnce(card: Card | null, at: number, rating: Rating): Card {
  const now = new Date(at)
  // Unless it came back the same day because you didn't recognize it.
  if (card?.last_review && card.due.getTime() > at && dayOf(card.last_review.getTime()) === dayOf(at) && rating !== 'forgot') return card
  return scheduler.next(card ?? createEmptyCard(now), now, GRADE[rating]).card
}

/** In the review pile: finished its lesson, or ticked as known. */
export const inReview = (c?: CaseProgress) => !!c && (c.learned || c.known)

export function dueCases(p: Progress, now: number): string[] {
  const endOfDay = new Date(now).setHours(23, 59, 59, 999)
  return [...p.cases]
    .filter(([id, c]) => CASE_BY_ID.has(id) && inReview(c) && c.card && c.card.due.getTime() <= endOfDay)
    .sort((a, b) => a[1].card!.due.getTime() - b[1].card!.due.getTime())
    .map(([id]) => id)
}

export const recent = (times: readonly number[], n = 5) => {
  const last = times.slice(-n).sort((a, b) => a - b)
  return last.length ? last[Math.floor((last.length - 1) / 2)] : null
}

export type Level = 'new' | 'learning' | 'known' | 'solid'
/** Solid means the gap between reviews has grown past three weeks. */
export function levelOf(c?: CaseProgress): Level {
  if (!inReview(c)) return c?.attempts ? 'learning' : 'new'
  if (!c!.card || c!.lastRating === 'forgot') return 'learning'
  return c!.card.stability >= 21 ? 'solid' : 'known'
}

/** With its penalty. A solve you didn't finish has no time. */
export const timeOf = (s: Solve) => (s.penalty === 'dnf' ? Infinity : s.ms + (s.penalty === 2 ? 2000 : 0))

/** Average of the last n solves the way competitions count it: drop best and worst. */
export function averageOf(solves: readonly Solve[], n: number): number | null {
  if (solves.length < n) return null
  const times = solves.slice(-n).map(timeOf).sort((a, b) => a - b)
  const drop = Math.ceil(n * 0.05)
  const mid = times.slice(drop, n - drop)
  // Rounded to the hundredth, as in competitions.
  return Math.round(mid.reduce((a, b) => a + b, 0) / mid.length / 10) * 10
}
