// Learn this cube's colors in this light, from a solved cube held four ways.

import { FACES, SOLVED, type Face } from '../cube/cube.ts'
import { apart, ColorTable, learnShade, relight, typicalPalette, type Palette } from './colors.ts'
import { colorsOf, Dice, Picture, readSlots, refine, scoreOf } from './look.ts'
import { angleBetween, facing, holdMatrix, homePose, POINTS, project, SPOTS, type Hold, type Lens, type Pose } from './pose.ts'
import { NORMALS } from '../cube/cube.ts'

/** Between them these show every side. The first is how you hold it anyway. */
export const HOLDS: readonly Hold[] = [
  { toward: 'B', up: 'U' },
  { toward: 'F', up: 'D' },
  { toward: 'R', up: 'U' },
  { toward: 'L', up: 'U' },
]

const FRAMES = 14
const WHITE = FACES.indexOf('D')
type RGB = [number, number, number]

export interface Lesson {
  /** Which of the four holds we're on, 4 when finished. */
  step: number
  /** 0 to 1 through this hold. */
  progress: number
  pose: Pose
  seen: boolean
  /** Two colors that look too alike here, once finished. */
  alike: [Face, Face] | null
}

export class Learner {
  private step = 0
  private held = 0
  private pose: Pose
  private palette: Palette = typicalPalette()
  private learned = new Set<number>()
  private pixels: RGB[][] = FACES.map(() => [])
  private dice = new Dice(3)
  private slots = new Float64Array(54 * 6)
  private solved = colorsOf(SOLVED)
  private lens: Lens
  table = new ColorTable(typicalPalette())

  constructor(lens: Lens) {
    this.lens = lens
    this.pose = homePose(lens, HOLDS[0])
  }

  get done() { return this.step >= HOLDS.length }
  get colors() { return this.palette }

  frame(pic: Picture): Lesson {
    if (this.done) return { step: 4, progress: 1, pose: this.pose, seen: true, alike: this.alike() }
    const { lens, dice, table, solved } = this
    const hold = HOLDS[this.step]
    const home = homePose(lens, hold)
    const tries = [refine(pic, table, lens, home, solved, dice, { angle: 0.22, shift: 0.7, size: 0.14 }, 6, 110)]
    if (this.held) tries.push(refine(pic, table, lens, this.pose, solved, dice, { angle: 0.08, shift: 0.2, size: 0.03 }, 4, 60))
    const best = tries.sort((a, b) => b.score - a.score)[0]
    const total = readSlots(pic, table, lens, best.pose, this.slots)
    const fit = total ? scoreOf(this.slots, solved) / total : 0
    const steady = angleBetween(best.pose.r, this.pose.r) < 0.14 && Math.hypot(best.pose.u - this.pose.u, best.pose.v - this.pose.v) < best.pose.s * 0.5
    const near = angleBetween(best.pose.r, holdMatrix(hold)) < 0.6
    const good = near && total > 9 && fit > 1.4
    this.pose = best.pose
    if (!good) this.held = Math.max(0, this.held - 2)
    else if (steady || !this.held) {
      this.held++
      this.collect(pic)
      if (this.held === 3 || this.held === 8) this.update()
    }
    if (this.held >= FRAMES) {
      this.update()
      this.step++
      this.held = 0
      if (!this.done) this.pose = homePose(lens, HOLDS[this.step])
    }
    return { step: this.step, progress: this.held / FRAMES, pose: this.pose, seen: good, alike: null }
  }

  private collect(pic: Picture) {
    const { lens, pose } = this
    FACES.forEach((face, f) => {
      if (facing(lens, pose, NORMALS[face]) < 0.3) return
      for (let i = f * 9; i < f * 9 + 9; i++) for (let j = 0; j < SPOTS; j++) {
        const p = (i * SPOTS + j) * 3
        const [x, y] = project(lens, pose, POINTS[p], POINTS[p + 1], POINTS[p + 2]).map(Math.round)
        if (x < 1 || y < 1 || x >= pic.width - 1 || y >= pic.height - 1) continue
        const sum: RGB = [0, 0, 0]
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (let k = 0; k < 3; k++) sum[k] += pic.rgb[((y + dy) * pic.width + x + dx) * 4 + k] / 9
        this.pixels[f].push(sum)
      }
    })
  }

  private update() {
    const typical = typicalPalette()
    this.pixels.forEach((px, f) => {
      const shade = learnShade(px, this.learned.has(WHITE) && f !== WHITE ? relight(typical[f], this.palette[WHITE]) : typical[f])
      if (!shade) return
      this.palette[f] = shade
      this.learned.add(f)
    })
    // Shift the guesses for colors not seen yet.
    if (this.learned.has(WHITE)) typical.forEach((t, f) => { if (!this.learned.has(f)) this.palette[f] = { ...t, ...relight(t, this.palette[WHITE]) } })
    this.table.build(this.palette)
  }

  private alike(): [Face, Face] | null {
    let worst: { d: number; pair: [Face, Face] } | null = null
    for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) {
      const d = apart(this.palette[a], this.palette[b])
      if (!worst || d < worst.d) worst = { d, pair: [FACES[a], FACES[b]] }
    }
    return worst && worst.d < 3 ? worst.pair : null
  }
}
