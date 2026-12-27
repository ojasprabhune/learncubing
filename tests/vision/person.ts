// Someone following the app on a made-up webcam. They turn when the arrow
// changes, sometimes get it wrong, and undo it when the app says so.

import { invertMove } from '../../src/cube/alg.ts'
import { applyMove, SOLVED, type Move, type State } from '../../src/cube/cube.ts'
import { ColorTable, type Palette } from '../../src/vision/colors.ts'
import { HOLDS, Learner } from '../../src/vision/learn.ts'
import { Dice, Picture } from '../../src/vision/look.ts'
import { lensFor } from '../../src/vision/pose.ts'
import { Tracker, type Report } from '../../src/vision/tracker.ts'
import { conditions, Film, H, W } from './film.ts'

const FPS = 30

export function calibrate(seed: number, trouble: number): { palette: Palette; seconds: number; ok: boolean; alike: string | null } {
  const film = new Film(conditions(seed, trouble))
  const learner = new Learner(lensFor(W, H))
  let n = 0
  let last = learner.frame(new Picture(film.shoot(0, SOLVED), W, H))
  while (!learner.done && n < 60 * FPS) {
    n++
    last = learner.frame(new Picture(film.shoot(n / FPS, SOLVED, undefined, HOLDS[last.step]), W, H))
  }
  return { palette: learner.colors, seconds: n / FPS, ok: learner.done, alike: last.alike?.join() ?? null }
}

export interface Trial {
  turns: number
  finished: boolean
  /** The app moved on when the turn hadn't been made. */
  falseSteps: number
  /** The app said wrong when it wasn't. */
  falseAlarms: number
  mistakes: number
  caught: number
  /** Seconds from the end of a turn to the app moving on. */
  delays: number[]
  /** Milliseconds of work per frame. */
  work: number
  log: string[]
}

export function follow(moves: Move[], seed: number, trouble: number, palette: Palette, slips = 0.08, onStuck?: (tracker: Tracker, truth: State, picture: Picture, t: number, film: Film) => void, onFrame?: (tracker: Tracker, report: Report, t: number, film: Film, done: number, turning: Move | null) => void): Trial {
  const film = new Film(conditions(seed, trouble))
  const dice = new Dice(seed * 31 + 7)
  const tracker = new Tracker(lensFor(W, H), new ColorTable(palette), moves)
  const out: Trial = { turns: moves.length, finished: false, falseSteps: 0, falseAlarms: 0, mistakes: 0, caught: 0, delays: [], work: 0, log: [] }
  let state: State = SOLVED
  /** Truth: how many listed turns are done, and any stray ones after that. */
  let done = 0
  let stray: Move[] = []
  let turning: { move: Move; start: number; length: number } | null = null
  let next = { at: 0.8 }
  let landed = 0
  let waiting = false
  let report: Report | null = null
  let shown = 0
  let alarm = false
  let slippedAt = -1
  let frames = 0
  for (let t = 0; t < moves.length * 4 + 10; t += 1 / FPS) {
    if (turning && t >= turning.start + turning.length) {
      state = applyMove(state, turning.move)
      if (stray.length) { if (turning.move === invertMove(stray.at(-1)!)) stray.pop(); else stray.push(turning.move) }
      else if (turning.move === moves[done]) done++
      else stray.push(turning.move)
      landed = t
      waiting = true
      turning = null
    }
    if (!turning && !waiting && t >= next.at && done < moves.length) {
      let move = stray.length ? invertMove(stray.at(-1)!) : moves[done]
      if (!stray.length && dice.next() < slips && slippedAt !== done) {
        slippedAt = done
        // The usual slip: right side, wrong way. Sometimes the wrong side.
        move = dice.next() < 0.6 && !move.endsWith('2') ? invertMove(move) : ['U', 'R', 'F', 'L', 'D', 'B'].filter((f) => f !== move[0])[Math.floor(dice.next() * 5)]
        out.mistakes++
      }
      turning = { move, start: t, length: (move.endsWith('2') ? 0.32 : 0.2) + dice.next() * 0.15 }
    }
    const px = film.shoot(t, state, turning ? { move: turning.move, part: Math.max(0, (t - turning.start) / turning.length) } : undefined)
    const t0 = performance.now()
    report = tracker.frame(new Picture(px, W, H, { x: 100, y: 0, w: 440, h: H }))
    out.work += performance.now() - t0
    onFrame?.(tracker, report, t, film, done, turning?.move ?? null)
    frames++

    // Moving on once a turn is clearly underway is fine. Moving on before it starts is not.
    const truth = done + (turning && !stray.length && turning.move === moves[done] && (t - turning.start) / turning.length > 0.25 ? 1 : 0)
    if (report.done > shown && report.done > truth) { out.falseSteps++; out.log.push(`${t.toFixed(2)} early: says ${report.done}, really ${done} ${stray}`) }
    shown = report.done
    const wrong = report.wrong.length > 0
    if (wrong && !alarm) {
      if (stray.length) out.caught++
      else { out.falseAlarms++; out.log.push(`${t.toFixed(2)} false alarm ${report.wrong} at ${done} next ${moves[done]}${turning ? ' turning ' + turning.move : ''}`) }
    }
    alarm = wrong
    if (waiting) {
      const settled = stray.length ? wrong && report.wrong.join() === stray.join() : report.done === done && !wrong
      if (settled) {
        waiting = false
        if (!stray.length) out.delays.push(t - landed)
        if (done === moves.length) { out.finished = true; break }
        next = { at: t + 0.35 + dice.next() * 0.4 }
      } else if (t - landed > 6) { out.log.push(`${t.toFixed(2)} stuck: says ${report.done} ${report.wrong}, really ${done} ${stray}, seen ${report.seen} fit ${report.fit.toFixed(2)}`); onStuck?.(tracker, state, new Picture(px, W, H), t, film); break }
    }
  }
  out.work /= frames
  return out
}
