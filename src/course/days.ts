import { averageOf, dayOf, timeOf, type Solve } from './progress.ts'

/** A day of solving. It runs from 4 AM to 4 AM, so a late night isn't cut in two. */
export interface Day {
  day: string
  solves: Solve[]
  /** Mean of everything you finished. Null if nothing was. */
  average: number | null
  best: number | null
}

const STARTS = 4
export function timerDay(at: number): string {
  const d = new Date(at)
  d.setHours(d.getHours() - STARTS)
  return dayOf(d.getTime())
}

export function dayFrom(day: string, solves: Solve[]): Day {
  const times = solves.map(timeOf).filter(Number.isFinite)
  return {
    day, solves,
    average: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length / 10) * 10 : null,
    best: times.length ? Math.min(...times) : null,
  }
}

/** Oldest first. */
export function daysOf(solves: readonly Solve[]): Day[] {
  const by = new Map<string, Solve[]>()
  for (const s of solves) {
    const day = timerDay(s.at)
    by.set(day, [...(by.get(day) ?? []), s])
  }
  return [...by].sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, list]) => dayFrom(day, list))
}

/** The best average of n in a row. */
export function bestAverageOf(solves: readonly Solve[], n: number): number | null {
  let best: number | null = null
  for (let end = n; end <= solves.length; end++) {
    const a = averageOf(solves.slice(end - n, end), n)!
    if (best === null || a < best) best = a
  }
  return best
}

/** Two to five round numbers that cover a range, in milliseconds. */
export function ticks(low: number, high: number): number[] {
  const step = [500, 1000, 2000, 5000, 10_000, 20_000, 30_000].find((s) => Math.floor(high / s) - Math.ceil(low / s) < 5) ?? 60_000
  const out: number[] = []
  for (let t = Math.ceil(low / step) * step; t <= high; t += step) out.push(t)
  return out
}
