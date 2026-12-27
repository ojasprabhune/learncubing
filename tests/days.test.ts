import { describe, expect, it } from 'vitest'
import { bestAverageOf, daysOf, ticks, timerDay } from '../src/course/days.ts'
import type { Solve } from '../src/course/progress.ts'

const solve = (at: string, ms: number, penalty?: 2 | 'dnf'): Solve => ({ id: at + ms, at: new Date(at).getTime(), ms, scramble: '', penalty })

describe('days on the timer', () => {
  it('run from 4 AM to 4 AM', () => {
    const day = (t: string) => timerDay(new Date(t).getTime())
    expect(day('2027-01-05T03:59:59')).toBe('2027-01-04')
    expect(day('2027-01-05T04:00:00')).toBe('2027-01-05')
    expect(day('2027-01-05T23:59:59')).toBe('2027-01-05')
    expect(day('2027-01-01T01:00:00')).toBe('2026-12-31')
    // The nights the clocks change, wherever this runs.
    for (const d of ['2027-03-14', '2027-11-07', '2027-03-28', '2027-10-31']) expect(day(`${d}T04:00:00`)).toBe(d)
  })
  it('keep every solve once, oldest day first, whatever order they arrive in', () => {
    const all = [solve('2027-01-05T12:00:00', 20_000), solve('2027-01-03T12:00:00', 30_000), solve('2027-01-04T01:00:00', 28_000), solve('2027-01-05T12:01:00', 22_000)]
    const days = daysOf(all)
    expect(days.map((d) => [d.day, d.solves.length, d.average, d.best])).toEqual([['2027-01-03', 2, 29_000, 28_000], ['2027-01-05', 2, 21_000, 20_000]])
  })
  it('count +2 and leave out solves you did not finish', () => {
    const [d] = daysOf([solve('2027-01-05T12:00:00', 20_000, 2), solve('2027-01-05T12:01:00', 30_000), solve('2027-01-05T12:02:00', 1000, 'dnf')])
    expect([d.solves.length, d.average, d.best]).toEqual([3, 26_000, 22_000])
    expect(daysOf([solve('2027-01-05T12:02:00', 1000, 'dnf')])[0]).toMatchObject({ average: null, best: null })
  })
})

it('finds the best run of five', () => {
  const s = [40, 30, 20, 21, 22, 23, 24, 50].map((x, i) => solve(`2027-01-05T12:0${i}:00`, x * 1000))
  expect(bestAverageOf(s, 5)).toBe(22_000)
  expect(bestAverageOf(s.slice(0, 4), 5)).toBeNull()
})

it('labels the graph with two to five round numbers', () => {
  for (let low = 4000; low < 60_000; low += 730) for (let reach = 1500; reach < 30_000; reach += 1130) {
    const t = ticks(low, low + 2 * reach)
    expect(t.length, `${low} ${reach}`).toBeGreaterThanOrEqual(2)
    expect(t.length, `${low} ${reach}`).toBeLessThanOrEqual(5)
    expect(t.every((x) => x >= low && x <= low + 2 * reach)).toBe(true)
  }
})
