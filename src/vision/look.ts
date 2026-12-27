// Compare a picture with what the cube should look like in a given pose.

import { SLOTS, type State } from '../cube/cube.ts'
import { binOf, COLORS_N, type ColorTable } from './colors.ts'
import { angleBetween, facing, NORMAL, OUTSIDE, POINTS, spin, mul, SPOTS, type Lens, type Pose } from './pose.ts'

/** A camera frame, reduced to color bins and lightly smoothed. */
export class Picture {
  bins: Uint32Array
  rgb: Uint8ClampedArray
  width: number
  height: number
  constructor(rgba: Uint8ClampedArray, width: number, height: number, area?: { x: number; y: number; w: number; h: number }) {
    this.width = width
    this.height = height
    this.rgb = rgba
    this.bins = new Uint32Array(width * height)
    const x0 = Math.max(1, Math.floor(area?.x ?? 0)), y0 = Math.max(1, Math.floor(area?.y ?? 0))
    const x1 = Math.min(width - 1, Math.ceil(area ? area.x + area.w : width)), y1 = Math.min(height - 1, Math.ceil(area ? area.y + area.h : height))
    const row = width * 4
    // Outside the area, bin 0 stands for black, which matches nothing.
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * width + x) * 4
        // A plus-shaped blur: cheap, and enough to calm webcam grain.
        const a = i - 4, b = i + 4, c = i - row, d = i + row
        const R = (rgba[i] * 2 + rgba[a] + rgba[b] + rgba[c] + rgba[d]) / 6
        const G = (rgba[i + 1] * 2 + rgba[a + 1] + rgba[b + 1] + rgba[c + 1] + rgba[d + 1]) / 6
        const B = (rgba[i + 2] * 2 + rgba[a + 2] + rgba[b + 2] + rgba[c + 2] + rgba[d + 2]) / 6
        this.bins[y * width + x] = binOf(R, G, B)
      }
    }
  }
}

const SIDE_OF = SLOTS.map((_, i) => Math.floor(i / 9))
/** Below this, a side is too edge-on to read. */
const EDGE_ON = 0.16

/** Colors for a position, as face numbers per slot. */
export const colorsOf = (state: State): Uint8Array => Uint8Array.from(state, (home) => Math.floor(home / 9))

const sides = new Float64Array(6)
function seeSides(lens: Lens, pose: Pose) {
  for (let f = 0; f < 6; f++) {
    const n = f * 27
    const v = facing(lens, pose, [NORMAL[n], NORMAL[n + 1], NORMAL[n + 2]])
    sides[f] = v < EDGE_ON ? 0 : v
  }
  return sides
}

/** How much a side counts. Edge-on sides are small and smeared. */
const weight = (seen: number) => Math.min(1, seen * 2)

/** How well the picture matches these colors in this pose. Higher is better. */
export function match(pic: Picture, table: ColorTable, lens: Lens, pose: Pose, colors: Uint8Array): number {
  seeSides(lens, pose)
  const { r, s } = pose
  const { bins, width, height } = pic
  const f = lens.f, z0 = f / s, cx = lens.width / 2, cy = lens.height / 2
  const x0 = (pose.u - cx) / s, y0 = (pose.v - cy) / s
  const { fit, sure } = table
  let score = 0
  for (let i = 0; i < 54; i++) {
    const seen = sides[SIDE_OF[i]]
    if (!seen) continue
    const color = colors[i]
    let sum = 0
    for (let j = 0; j < SPOTS; j++) {
      const p = (i * SPOTS + j) * 3
      const x = POINTS[p], y = POINTS[p + 1], z = POINTS[p + 2]
      const k = f / (z0 + r[6] * x + r[7] * y + r[8] * z)
      const px = (cx + (x0 + r[0] * x + r[1] * y + r[2] * z) * k) | 0
      const py = (cy + (y0 + r[3] * x + r[4] * y + r[5] * z) * k) | 0
      if (px < 1 || py < 1 || px >= width - 1 || py >= height - 1) { sum -= 1; continue }
      sum += fit[bins[py * width + px] * COLORS_N + color]
    }
    score += (weight(seen) * sum) / SPOTS
  }
  // The cube has to stop where its edge is, which matters most when a side is all one color.
  for (const o of OUTSIDE) {
    const seen = sides[SIDE_OF[o.slot]]
    if (!seen) continue
    const pastFace = o.past[1] === 1 ? 0 : o.past[0] === 1 ? 1 : o.past[2] === 1 ? 2 : o.past[1] === -1 ? 3 : o.past[0] === -1 ? 4 : 5
    if (sides[pastFace]) continue
    const [x, y, z] = o.p
    const k = f / (z0 + r[6] * x + r[7] * y + r[8] * z)
    const px = (cx + (x0 + r[0] * x + r[1] * y + r[2] * z) * k) | 0
    const py = (cy + (y0 + r[3] * x + r[4] * y + r[5] * z) * k) | 0
    if (px < 1 || py < 1 || px >= width - 1 || py >= height - 1) continue
    const bin = bins[py * width + px] * COLORS_N
    // The same color carrying on past the edge is the worst sign, but any cube color there means a side got left out.
    let any = 0
    for (let c = 0; c < COLORS_N; c++) any += sure[bin + c]
    score -= weight(seen) * (0.9 * any + 0.9 * sure[bin + colors[o.slot]])
  }
  return score
}

/** The fit of every slot against every color, so any number of positions can be scored at once. */
export function readSlots(pic: Picture, table: ColorTable, lens: Lens, pose: Pose, out: Float64Array): number {
  seeSides(lens, pose)
  const { r, s } = pose
  const { bins, width, height } = pic
  const f = lens.f, z0 = f / s, cx = lens.width / 2, cy = lens.height / 2
  const x0 = (pose.u - cx) / s, y0 = (pose.v - cy) / s
  out.fill(0)
  let total = 0
  for (let i = 0; i < 54; i++) {
    const seen = sides[SIDE_OF[i]]
    if (!seen) continue
    const w = weight(seen)
    total += w
    for (let j = 0; j < SPOTS; j++) {
      const p = (i * SPOTS + j) * 3
      const x = POINTS[p], y = POINTS[p + 1], z = POINTS[p + 2]
      const k = f / (z0 + r[6] * x + r[7] * y + r[8] * z)
      const px = (cx + (x0 + r[0] * x + r[1] * y + r[2] * z) * k) | 0
      const py = (cy + (y0 + r[3] * x + r[4] * y + r[5] * z) * k) | 0
      if (px < 1 || py < 1 || px >= width - 1 || py >= height - 1) continue
      const bin = bins[py * width + px] * COLORS_N
      for (let c = 0; c < 6; c++) out[i * 6 + c] += (w * table.fit[bin + c]) / SPOTS
    }
  }
  return total
}

export function scoreOf(slots: Float64Array, colors: Uint8Array): number {
  let sum = 0
  for (let i = 0; i < 54; i++) sum += slots[i * 6 + colors[i]]
  return sum
}

/** Small steady random numbers, so the same video always gives the same answer. */
export class Dice {
  private a: number
  constructor(seed = 1) { this.a = seed }
  next() {
    this.a = (this.a + 0x6d2b79f5) | 0
    let t = Math.imul(this.a ^ (this.a >>> 15), 1 | this.a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  /** Bell curve, mean 0 and spread 1. */
  bell() { return Math.sqrt(-2 * Math.log(1 - this.next())) * Math.cos(2 * Math.PI * this.next()) }
}

/** Hands can't make a cube jump or change size between frames, so poses far from the recent ones cost points. */
export interface Anchor { pose: Pose; angle: number; shift: number; size: number }
const strain = (a: Anchor | undefined, p: Pose) => {
  if (!a) return 0
  const d = angleBetween(a.pose.r, p.r) / a.angle
  const m = Math.hypot(p.u - a.pose.u, p.v - a.pose.v) / a.pose.s / a.shift
  const z = Math.log(p.s / a.pose.s) / a.size
  return 0.5 * (d * d + m * m + z * z)
}

export interface Reach { angle: number; shift: number; size: number }

/** Search around a pose for the one that fits best, taking smaller and smaller steps. */
export function refine(pic: Picture, table: ColorTable, lens: Lens, from: Pose, colors: Uint8Array, dice: Dice, reach: Reach, rounds: number, tries: number, anchor?: Anchor): { pose: Pose; score: number } {
  let best = from
  let score = match(pic, table, lens, from, colors) - strain(anchor, from)
  let scale = 1
  for (let n = 0; n < rounds; n++) {
    const center = best
    for (let t = 0; t < tries; t++) {
      const a = reach.angle * scale, m = reach.shift * scale * center.s, z = reach.size * scale
      // Half the tries change everything, the rest one thing at a time.
      const only = t % 2 ? -1 : Math.floor(dice.next() * 6)
      const g = (k: number) => (only < 0 || only === k ? dice.bell() : 0)
      const next: Pose = { r: mul(spin(g(0) * a, g(1) * a, g(2) * a), center.r), u: center.u + g(3) * m, v: center.v + g(4) * m, s: center.s * Math.exp(g(5) * z) }
      const got = match(pic, table, lens, next, colors) - strain(anchor, next)
      if (got > score) { score = got; best = next }
    }
    scale *= 0.55
  }
  return { pose: best, score }
}
