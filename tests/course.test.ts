import { describe, expect, it } from 'vitest'
import { bonusOpen, currentStage, nextNew, STAGES, slotsFor } from '../src/course/plan.ts'
import { averageOf, dueCases, levelOf, replay, type Solve } from '../src/course/progress.ts'
import { lessonProblems, recognitionRound, reviewProblems, today } from '../src/course/session.ts'
import { ALL_CASES, CASE_BY_ID } from '../src/data/index.ts'
import type { EventBody, LogEvent } from '../src/store/events.ts'

const DAY = 86_400_000
const T0 = new Date('2027-01-04T18:00:00').getTime()
let n = 0
const ev = (at: number, body: EventBody): LogEvent => ({ ...body, id: `e${n++}`, at })
const solve = (ms: number, penalty?: 2 | 'dnf'): Solve => ({ id: '', at: 0, ms, scramble: '', penalty })

it('teaches every case exactly once', () => {
  const all = STAGES.flatMap((s) => s.cases)
  expect(all.length).toBe(ALL_CASES.length)
  expect(new Set(all)).toEqual(new Set(ALL_CASES.map((c) => c.id)))
})

describe('what comes next', () => {
  it('starts with a PLL and an F2L case', () => {
    expect(nextNew(replay([]), 2).map((id) => CASE_BY_ID.get(id)!.set).sort()).toEqual(['f2l', 'pll'])
  })
  it('skips cases you ticked as known', () => {
    const [first] = nextNew(replay([]), 1)
    expect(nextNew(replay([ev(T0, { type: 'known', caseId: first, known: true })]), 1)).not.toContain(first)
  })
  it('keeps the bonus stage shut until 15 seconds, or by hand', () => {
    const core = STAGES.slice(0, 3).flatMap((s) => s.cases).map((id) => ev(T0, { type: 'learned', caseId: id }))
    expect(nextNew(replay(core), 2)).toEqual([])
    const fast = Array.from({ length: 12 }, () => ev(T0, { type: 'solve', ms: 14_500, scramble: '' }))
    expect(bonusOpen(replay(fast))).toBe(true)
    expect(nextNew(replay([...core, ...fast]), 2).length).toBe(2)
    expect(bonusOpen(replay([ev(T0, { type: 'setting', key: 'bonus', value: true })]))).toBe(true)
  })
  it('opens more slots as you go', () => {
    expect(slotsFor(replay([]))).toEqual(['FR'])
    const done = (k: number) => replay(STAGES.slice(0, k).flatMap((s) => s.cases).map((id) => ev(T0, { type: 'learned', caseId: id })))
    expect(currentStage(done(1)).id).toBe(2)
    expect(slotsFor(done(1)).length).toBe(2)
    expect(slotsFor(done(2)).length).toBe(4)
  })
})

describe('review', () => {
  const got = (at: number, rating: 'got' | 'slow' | 'forgot' = 'got') => ev(at, { type: 'attempt', caseId: 'pll-t', rating, ms: 2000, mode: 'review' })
  const learned = ev(T0, { type: 'learned', caseId: 'pll-t' })
  const gap = (events: LogEvent[]) => { const c = replay(events).cases.get('pll-t')!.card!; return (c.due.getTime() - c.last_review!.getTime()) / DAY }

  it('gaps grow when you get it right', () => {
    const log = [learned, got(T0)]
    const gaps = [gap(log)]
    for (let i = 0; i < 4; i++) { log.push(got(replay(log).cases.get('pll-t')!.card!.due.getTime())); gaps.push(gap(log)) }
    expect(gaps.every((g, i) => i === 0 || g > gaps[i - 1])).toBe(true)
    expect(gaps[4]).toBeGreaterThan(20)
    expect(levelOf(replay(log).cases.get('pll-t'))).toBe('solid')
  })
  it('a miss brings it back soon', () => {
    const log = [learned, got(T0), got(T0 + 5 * DAY), got(T0 + 20 * DAY)]
    expect(gap([...log, got(T0 + 60 * DAY, 'forgot')])).toBeLessThan(gap([...log, got(T0 + 60 * DAY)]) / 3)
  })
  it('slow comes back sooner than got it', () => expect(gap([learned, got(T0), got(T0 + 5 * DAY, 'slow')])).toBeLessThan(gap([learned, got(T0), got(T0 + 5 * DAY)])))
  it('ten tries in a day count once', () => expect(gap([learned, ...Array.from({ length: 10 }, (_, i) => got(T0 + i * 1000))])).toBe(gap([learned, got(T0)])))
  it('only shows cases that are due and learned', () => {
    const p = replay([learned, got(T0), ev(T0, { type: 'attempt', caseId: 'pll-y', rating: 'forgot', mode: 'lesson' })])
    expect(dueCases(p, T0)).toEqual([])
    expect(dueCases(p, T0 + 30 * DAY)).toEqual(['pll-t'])
  })
  it('undoing a rating removes it', () => {
    const e = got(T0)
    expect(replay([e, ev(T0 + 1, { type: 'remove', target: e.id })]).cases.get('pll-t')).toBeUndefined()
  })
})

describe('recognizing', () => {
  const seen = (at: number, caseId: string, known: boolean, ms = 900) => ev(at, { type: 'recognize', caseId, ms, known })
  const tick = (caseId: string, at = T0) => ev(at, { type: 'known', caseId, known: true })
  const four = ['pll-t', 'pll-ua', 'oll-27', 'oll-45']

  it('waits until you know four cases', () => {
    expect(today(replay(four.slice(0, 3).map((id) => tick(id))), T0).recognize).toBe(null)
    expect(today(replay(four.map((id) => tick(id))), T0).recognize).toBe('todo')
  })
  it('only shows PLL and OLL cases you know, each once', () => {
    const round = recognitionRound(replay([...four, 'f2l-3', 'f2l-4'].map((id) => tick(id))), 'a')
    expect(round.map((f) => f.caseId).sort()).toEqual([...four].sort())
  })
  it('is done for the day after one round', () => {
    const log = [...four.map((id) => tick(id)), ...four.map((id, i) => seen(T0 + i, id, true))]
    expect(today(replay(log), T0 + 60_000).recognize).toBe('done')
    expect(today(replay(log), T0 + DAY).recognize).toBe('todo')
  })
  it('learning another case the same day keeps it done', () => {
    const log = [...four.map((id) => tick(id)), ...four.map((id, i) => seen(T0 + i, id, true)), ev(T0 + 9000, { type: 'learned', caseId: 'pll-y' })]
    expect(today(replay(log), T0 + 60_000)).toMatchObject({ recognize: 'done', round: 5 })
    expect(today(replay(log), T0 + DAY).recognize).toBe('todo')
  })
  it('brings back what you missed, never saw, or were slow at', () => {
    const many = ALL_CASES.filter((c) => c.set === 'pll').map((c) => c.id)
    const [missed, unseen, slow, ...quick] = many
    const p = replay([...many.map((id) => tick(id)), seen(T0, missed, false), ...[0, 1, 2].map((i) => seen(T0 + i, slow, true, 6000)), ...quick.map((id) => seen(T0, id, true, 500))])
    for (const s of ['a', 'b', 'c', 'd', 'e', 'f']) {
      const ids = recognitionRound(p, s).map((f) => f.caseId)
      expect(ids).toHaveLength(10)
      expect(ids).toEqual(expect.arrayContaining([missed, unseen, slow]))
    }
  })
  it('a miss makes the case due today, and reviewing it clears that', () => {
    const start = [tick('pll-t'), ev(T0, { type: 'attempt', caseId: 'pll-t', rating: 'got', mode: 'review' })]
    expect(dueCases(replay(start), T0 + 1000)).toEqual([])
    const missed = [...start, seen(T0 + 2000, 'pll-t', false)]
    expect(dueCases(replay(missed), T0 + 3000)).toEqual(['pll-t'])
    const after = replay([...missed, ev(T0 + 4000, { type: 'attempt', caseId: 'pll-t', rating: 'got', mode: 'review' })])
    expect(dueCases(after, T0 + 5000)).toEqual([])
    expect(dueCases(after, T0 + 60 * DAY)).toEqual(['pll-t'])
  })
  it('knowing it on sight never moves a review', () => {
    const due = (log: LogEvent[]) => replay(log).cases.get('pll-t')!.card!.due.getTime()
    expect(due([tick('pll-t'), seen(T0 + 5, 'pll-t', true)])).toBe(due([tick('pll-t')]))
  })
})

describe('problem lists', () => {
  const known = ['pll-t', 'pll-ua', 'oll-27', 'oll-45', 'f2l-4', 'f2l-1'].map((caseId) => ev(T0, { type: 'known', caseId, known: true }))
  const p = replay(known)
  it('a lesson is 5 alone, 4 mixed, 3 chained', () => {
    const list = lessonProblems(p, 'pll-y')
    expect(list.length).toBe(12)
    expect(list.slice(0, 5).every((s) => s.parts.length === 1 && s.parts[0].caseId === 'pll-y')).toBe(true)
    expect(list.slice(5, 9).filter((s) => s.parts[0].caseId !== 'pll-y').length).toBe(3)
    expect(list.slice(9).every((s) => s.parts.length === 3 && s.parts.at(-1)!.caseId === 'pll-y')).toBe(true)
    // Nothing you haven't learned yet sneaks in.
    const ok = new Set([...known.map((e) => (e as { caseId: string }).caseId), 'pll-y'])
    expect(list.flatMap((s) => s.parts).every((x) => ok.has(x.caseId))).toBe(true)
  })
  it('is the same list every time, and more pages are different', () => {
    expect(lessonProblems(p, 'pll-y')).toEqual(lessonProblems(p, 'pll-y'))
    expect(lessonProblems(p, 'pll-y', 1)).not.toEqual(lessonProblems(p, 'pll-y'))
  })
  it('works on day one with nothing learned', () => expect(lessonProblems(replay([]), 'pll-t').every((s) => s.parts.length === 1)).toBe(true))
  it('uses your own algorithm where you swapped it', () => {
    const mine = replay([...known, ev(T0, { type: 'alg', caseId: 'pll-y', alg: "F R' F R2 U' R' U' R U R' F' R U R' U' F'" })])
    expect(lessonProblems(mine, 'pll-y')[0].parts[0].alg).toContain("F R' F")
  })
  it('review covers each due case once', () => {
    const list = reviewProblems(p, T0 + 30 * DAY)
    expect(list.map((s) => s.parts[0].caseId).sort()).toEqual([...p.cases.keys()].sort())
  })
  it('today holds at most two new cases', () => expect(today(p, T0).fresh.length).toBe(2))
})

it('averages drop the best and worst', () => {
  expect(averageOf([10, 20, 30, 40, 50].map((s) => solve(s * 1000)), 5)).toBe(30_000)
  expect(averageOf([solve(10_000), solve(20_000), solve(30_000), solve(40_000), solve(50_000, 'dnf')], 5)).toBe(30_000)
  expect(averageOf([solve(10_000), solve(20_000), solve(30_000), solve(40_000, 'dnf'), solve(50_000, 'dnf')], 5)).toBe(Infinity)
  expect(averageOf([solve(1)], 5)).toBeNull()
})
