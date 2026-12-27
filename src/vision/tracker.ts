// Follow a real cube through a known list of turns.
//
// It never reads the cube from nothing. It keeps a running belief over the few
// positions the cube could be in (where it was, the next turn done, any wrong
// turn, a wrong turn undone) and lets each frame nudge that belief.

import { applyMove, SOLVED, type Move, type State } from '../cube/cube.ts'
import { invertMove } from '../cube/alg.ts'
import type { ColorTable } from './colors.ts'
import { colorsOf, Dice, Picture, readSlots, refine, scoreOf } from './look.ts'
import { angleBetween, blend, holdMatrix, homePose, NORMAL_HOLD, type Lens, type Pose } from './pose.ts'

const TURNS: Move[] = ['U', 'R', 'F', 'D', 'L', 'B'].flatMap((f) => [f, `${f}'`, `${f}2`])
const other = (a: Move, b: Move) => {
  // The single turn left after doing b when a was wanted, for the same side.
  const n = (m: Move) => (m.endsWith('2') ? 2 : m.endsWith("'") ? 3 : 1)
  return ['', a[0], `${a[0]}2`, `${a[0]}'`][(n(a) - n(b) + 4) % 4]
}

interface Guess {
  key: string
  state: State
  colors: Uint8Array
  /** Turns done correctly. */
  done: number
  /** Turns since then that aren't on the list. */
  extra: Move[]
  belief: number
}

export interface Report {
  /** The cube can be seen well enough to judge. */
  seen: boolean
  /** Turns done correctly. */
  done: number
  /** Halfway through a half turn. */
  partway: boolean
  /** Turns that shouldn't have happened, oldest first. Empty when all is well. */
  wrong: Move[]
  pose: Pose
  /** 0 to 1, how well the picture fits. */
  fit: number
}

/** Chance per frame of a turn landing. The listed turn is far more likely than a stray one. */
const LISTED = Math.log(0.04)
const STRAY = Math.log(0.0006)
const UNDO = Math.log(0.03)
/** How fast old evidence fades, and how much one frame may say. Neighboring frames share the same mistakes. */
const FADE = 0.9
const VOICE = 0.3

/** Frames of closer searching after the cube is found. */
const SETTLE = 14
const POOR = 15
/** How well the cube must match where it should start, for how many frames, before any turn counts. */
const ARM_FIT = 2.4
const ARM_FRAMES = 4
/** Give up waiting for a perfect match after this many frames, and judge anyway. */
const ARM_LIMIT = 150
const SURE_NEXT = 3
const SURE_WRONG = 6

export class Tracker {
  private guesses: Guess[]
  private slots = new Float64Array(54 * 6)
  private dice = new Dice(7)
  private lost = 99
  /** Frames since the cube was found. The first ones get a longer, closer search. */
  private settling = 0
  /** Frames in a row with a poor fit, which means it may have locked onto the wrong place. */
  private poor = 0
  /** Turns only count once the cube has been seen where it should start. */
  private armed = false
  private calm = 0
  private waited = 0
  private startColors: Uint8Array
  private leading = { key: '', frames: 0 }
  private pose: Pose
  /** Where the cube has been lately, smoothed. */
  private steady: Pose
  private report: Report
  private moves: readonly Move[]
  private path: State[]
  private lens: Lens
  table: ColorTable

  /** `start` is how many turns are already done, when picking up part way through. */
  constructor(lens: Lens, table: ColorTable, moves: readonly Move[], pose?: Pose, start = 0) {
    this.lens = lens
    this.table = table
    this.moves = moves
    this.path = [SOLVED]
    for (const m of moves) this.path.push(applyMove(this.path.at(-1)!, m))
    this.pose = pose ?? homePose(lens, NORMAL_HOLD)
    this.steady = this.pose
    this.guesses = [this.guess(this.path[start], start, [], 0)]
    this.startColors = this.guesses[0].colors
    this.report = { seen: false, done: start, partway: false, wrong: [], pose: this.pose, fit: 0 }
  }

  private guess(state: State, done: number, extra: Move[], belief: number): Guess {
    return { key: String.fromCharCode(...state), state, colors: colorsOf(state), done, extra, belief }
  }

  /** Every position reachable with one more turn, with how likely that is. */
  private spread() {
    const next = new Map<string, Guess>()
    const add = (g: Guess) => {
      const had = next.get(g.key)
      if (!had) next.set(g.key, g)
      else {
        const [hi, lo] = had.belief > g.belief ? [had, g] : [g, had]
        next.set(g.key, { ...hi, belief: hi.belief + Math.log1p(Math.exp(lo.belief - hi.belief)) })
      }
    }
    for (const g of this.guesses) {
      const b = g.belief * FADE
      add({ ...g, belief: b })
      if (b < -7) continue
      const want = this.moves[g.done]
      for (const turn of TURNS) {
        const state = applyMove(g.state, turn)
        const last = g.extra.at(-1)
        let done = g.done, extra = [...g.extra, turn], cost = STRAY
        if (!last) {
          if (turn === want) { done++; extra = []; cost = LISTED }
          else if (want?.endsWith('2') && turn[0] === want[0]) cost = LISTED - 0.7
          else if (g.done > 0 && turn === invertMove(this.moves[g.done - 1])) { done--; extra = []; cost = STRAY }
        } else if (turn[0] === last[0]) {
          // More of the same side: undoes it, fixes it, or changes which wrong turn it is.
          const sum = other(turn, invertMove(last))
          extra = g.extra.slice(0, -1)
          if (sum) extra.push(sum)
          if (extra.length === 1 && extra[0] === want) { done++; extra = [] }
          cost = !extra.length ? UNDO : STRAY
        }
        if (extra.length > 3) continue
        add(this.guess(state, done, extra, b + cost))
      }
    }
    return [...next.values()]
  }

  frame(pic: Picture): Report {
    const { lens, table, dice } = this
    // Look for the cube as each of the likeliest positions, the next listed turn included.
    // Otherwise a wrong idea of the position can shift the pose until it seems right.
    const top = this.guesses.slice(0, 2).map((g) => g.colors)
    const lead0 = this.guesses[0]
    if (!lead0.extra.length && lead0.done < this.moves.length) top.push(colorsOf(this.path[lead0.done + 1]))
    // Find the cube again from the last place, or from a wider area once it's been lost.
    const wide = this.lost > 8
    const home = homePose(lens, NORMAL_HOLD)
    let best = { pose: this.pose, score: -Infinity }
    const anchor = { pose: this.steady, angle: 0.07, shift: 0.16, size: 0.018 }
    for (const colors of wide ? top.slice(0, 1) : top) {
      const tries = wide
        ? [refine(pic, table, lens, this.pose, colors, dice, { angle: 0.25, shift: 0.7, size: 0.12 }, 6, 250), refine(pic, table, lens, home, colors, dice, { angle: 0.3, shift: 1, size: 0.2 }, 9, 500)]
        : this.settling < SETTLE
          ? [refine(pic, table, lens, this.pose, colors, dice, { angle: 0.14, shift: 0.22, size: 0.05 }, 7, 160)]
          : [refine(pic, table, lens, this.pose, colors, dice, { angle: 0.05, shift: 0.12, size: 0.015 }, 4, 45, anchor)]
      for (const t of tries) if (t.score > best.score) best = t
    }
    // Cubes don't flip over between frames. If the best fit says so, it found something else.
    const askew = angleBetween(best.pose.r, holdMatrix(NORMAL_HOLD)) > 0.95
    const total = readSlots(pic, table, lens, best.pose, this.slots)
    let next = this.spread()
    const scores = next.map((g) => scoreOf(this.slots, g.colors))
    const fit = total ? Math.max(...scores) / total : 0
    const seen = !askew && total > 8 && fit > (this.lost ? 1.5 : 1.1)
    if (!seen) {
      this.lost++
      if (wide || askew) this.pose = this.lost > 30 ? home : this.pose
      return (this.report = { ...this.report, seen: this.lost < 6 && this.report.seen, pose: this.pose, fit: clamp(fit / 4) })
    }
    this.steady = this.lost ? best.pose : blend(this.steady, best.pose, 0.3, 0.06)
    this.settling = this.lost ? 0 : this.settling + 1
    this.lost = 0
    this.pose = best.pose
    // A good lock fits nearly every sticker. A poor one for half a second is likely a wrong
    // place (say, the cube still turned from the last calibration hold), so look again widely.
    this.poor = fit > 2.6 ? 0 : this.poor + 1
    if (this.poor >= POOR) { this.poor = 0; this.lost = 9; this.settling = 0; this.pose = home }

    if (!this.armed) {
      const own = total ? scoreOf(this.slots, this.startColors) / total : 0
      this.calm = own > ARM_FIT ? this.calm + 1 : Math.max(0, this.calm - 1)
      this.waited++
      if (this.calm >= ARM_FRAMES || this.waited > ARM_LIMIT) this.armed = true
      else return (this.report = { ...this.report, seen: false, pose: this.pose, fit: clamp(fit / 4) })
    }

    next.forEach((g, i) => { g.belief += VOICE * scores[i] })
    const most = Math.max(...next.map((g) => g.belief))
    next = next.filter((g) => g.belief > most - 12).sort((a, b) => b.belief - a.belief).slice(0, 40)
    for (const g of next) g.belief -= most
    this.guesses = next

    // Judge by what the guesses mean, not by which exact position leads. Two wrong
    // guesses that look the same from here (a turn of the hidden front, say) still agree
    // that something is wrong.
    const mass = (xs: number[]) => (xs.length ? Math.max(...xs) + Math.log(xs.reduce((a, b) => a + Math.exp(b - Math.max(...xs)), 0)) : -Infinity)
    const wanted = (g: Guess) => this.moves[g.done]
    const isPartway = (g: Guess) => g.extra.length === 1 && !!wanted(g)?.endsWith('2') && g.extra[0][0] === wanted(g)![0]
    const groups = new Map<string, Guess[]>()
    for (const g of next) {
      const name = !g.extra.length ? `done ${g.done}` : isPartway(g) ? `partway ${g.done}` : 'wrong'
      groups.set(name, [...(groups.get(name) ?? []), g])
    }
    const ranked = [...groups].map(([name, gs]) => ({ name, gs, belief: mass(gs.map((g) => g.belief)) })).sort((a, b) => b.belief - a.belief)
    const best1 = ranked[0]
    const margin = ranked[1] ? best1.belief - ranked[1].belief : 99
    this.leading = this.leading.key === best1.name ? { key: best1.name, frames: this.leading.frames + 1 } : { key: best1.name, frames: 1 }
    const { frames } = this.leading
    const lead = best1.gs[0]
    const report: Report = { ...this.report, seen: true, pose: this.pose, fit: clamp(fit / 4) }
    if (best1.name === 'wrong') { if (margin > SURE_WRONG && frames >= 7) Object.assign(report, { done: lead.done, wrong: lead.extra, partway: false }) }
    else if (margin > SURE_NEXT && frames >= 2) Object.assign(report, { done: lead.done, wrong: [], partway: best1.name.startsWith('partway') })
    return (this.report = report)
  }

  /** For tests and tuning. */
  get inside() { return { guesses: this.guesses, lost: this.lost } }
}

const clamp = (v: number) => Math.min(1, Math.max(0, v))
