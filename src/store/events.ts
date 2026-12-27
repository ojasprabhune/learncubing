// Everything you do is saved as a small event that never changes. Progress is
// worked out by replaying them, so merging a backup or another device's history
// is just a union by id and can't lose or double-count anything.
import type { F2LSlot } from '../cube/cases.ts'

export type Rating = 'got' | 'slow' | 'forgot'

export type EventBody =
  /** One case solved in a problem. ms is missing when it wasn't timed alone. */
  | { type: 'attempt'; caseId: string; slot?: F2LSlot; rating: Rating; ms?: number; mode: 'lesson' | 'review' | 'free' }
  /** You ticked a case as already known, or unticked it. */
  | { type: 'known'; caseId: string; known: boolean }
  /** You finished a case's lesson. */
  | { type: 'learned'; caseId: string }
  /** You chose your own algorithm, or went back to the default with null. */
  | { type: 'alg'; caseId: string; slot?: F2LSlot; alg: string | null }
  /** A full timed solve. Splits are the times you reached cross, F2L and OLL. */
  | { type: 'solve'; ms: number; scramble: string; splits?: number[]; penalty?: 2 | 'dnf' }
  /** Result of a skill drill. Lower or higher is better depending on the drill. */
  | { type: 'drill'; drill: 'cross' | 'look' | 'sides'; score: number; detail?: string }
  | { type: 'remove'; target: string }
  | { type: 'setting'; key: string; value: unknown }
  | { type: 'session' }

export type LogEvent = EventBody & { id: string; at: number }

export const isLogEvent = (x: unknown): x is LogEvent => {
  const e = x as LogEvent
  return !!e && typeof e === 'object' && typeof e.id === 'string' && Number.isFinite(e.at) && typeof e.type === 'string'
}
