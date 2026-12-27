// A made-up webcam. Draws a stickerless cube held in two hands in front of a
// cluttered room, with grain, blur, glare, a color cast and unsteady hands.

import { FACES, NORMALS, turnOf, type Move, type State, type Vec } from '../../src/cube/cube.ts'
import { SLOTS } from '../../src/cube/cube.ts'
import { Dice } from '../../src/vision/look.ts'
import { holdMatrix, mul, NORMAL_HOLD, spin, type Hold, type Mat } from '../../src/vision/pose.ts'

export const W = 640
export const H = 360

export interface Conditions {
  seed: number
  /** 0 is a tidy studio, 1 is a bad day. */
  trouble: number
  fingers: number
  /** Per-channel gain, for warm or cool light. */
  cast: [number, number, number]
  /** How bright the room is. */
  light: number
  grain: number
  blur: number
  /** Real focal length against the assumed one. */
  zoom: number
  lean: number
  shirt: [number, number, number]
}

const PAINT: Record<string, [number, number, number]> = { U: [244, 214, 32], D: [236, 236, 234], F: [26, 168, 84], B: [24, 82, 196], R: [246, 112, 28], L: [196, 28, 38] }
const SKINS: [number, number, number][] = [[226, 178, 150], [198, 144, 112], [150, 100, 72], [108, 72, 54]]

type P2 = [number, number]

export class Film {
  readonly rgba = new Uint8ClampedArray(W * H * 4)
  private room = new Float32Array(W * H * 3)
  private work = new Float32Array(W * H * 3)
  private grain = new Float32Array(1 << 16)
  private dice: Dice
  private skin: [number, number, number]
  private phase: number[]
  private c: Conditions

  constructor(c: Conditions) {
    this.c = c
    this.dice = new Dice(c.seed * 7919 + 13)
    this.skin = SKINS[c.seed % SKINS.length]
    this.phase = Array.from({ length: 24 }, () => this.dice.next() * 6.28)
    for (let i = 0; i < this.grain.length; i++) this.grain[i] = this.dice.bell()
    this.paintRoom()
  }

  private paintRoom() {
    const d = this.dice
    const wall = [150 + d.next() * 70, 150 + d.next() * 60, 145 + d.next() * 60]
    for (let i = 0; i < W * H; i++) for (let k = 0; k < 3; k++) this.room[i * 3 + k] = wall[k] * (1 - 0.3 * (i / (W * H)))
    const n = Math.round(4 + this.c.trouble * 16)
    for (let i = 0; i < n; i++) {
      // Clutter, some of it in cube colors.
      const col = d.next() < 0.5 ? PAINT[FACES[Math.floor(d.next() * 6)]] : ([d.next() * 255, d.next() * 255, d.next() * 255] as [number, number, number])
      const x = d.next() * W, y = d.next() * H * 0.8, w = 15 + d.next() * 90, h = 15 + d.next() * 90
      this.poly(this.room, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], col, 0.75)
    }
    const oval = (cx: number, cy: number, rx: number, ry: number, col: [number, number, number]) => this.poly(this.room, Array.from({ length: 28 }, (_, i): P2 => [cx + rx * Math.cos(i * 0.2244), cy + ry * Math.sin(i * 0.2244)]), col, 1)
    const cx = W / 2 + d.bell() * 30
    this.poly(this.room, [[cx - 190, H], [cx - 120, H * 0.5], [cx + 120, H * 0.5], [cx + 190, H]], this.c.shirt, 1)
    oval(cx, H * 0.2, 62, 84, this.skin)
  }

  private poly(buf: Float32Array, pts: P2[], col: readonly number[], mix: number) {
    let lo = Infinity, hi = -Infinity
    for (const p of pts) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]) }
    for (let y = Math.max(0, Math.ceil(lo)); y <= Math.min(H - 1, hi); y++) {
      let a = Infinity, b = -Infinity
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length]
        if (p[1] === q[1] || y < Math.min(p[1], q[1]) || y > Math.max(p[1], q[1])) continue
        const x = p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0])
        a = Math.min(a, x); b = Math.max(b, x)
      }
      for (let x = Math.max(0, Math.ceil(a)); x <= Math.min(W - 1, b); x++) {
        const i = (y * W + x) * 3
        for (let k = 0; k < 3; k++) buf[i + k] += (col[k] - buf[i + k]) * mix
      }
    }
  }

  private wave(k: number, t: number, speed = 1) {
    return 0.6 * Math.sin(t * 1.1 * speed + this.phase[k % 24]) + 0.4 * Math.sin(t * 2.7 * speed + this.phase[(k + 7) % 24])
  }

  /** The true orientation at a moment. */
  orientation(t: number, hold: Hold): Mat {
    const w = 0.05 + this.c.trouble * 0.09
    return mul(spin(this.wave(0, t) * w, this.wave(1, t) * w * 1.3, this.wave(2, t) * w), holdMatrix(hold, this.c.lean))
  }

  /** Draw a moment: the position, and maybe a turn part of the way through. */
  shoot(t: number, state: State, turning?: { move: Move; part: number }, hold: Hold = NORMAL_HOLD): Uint8ClampedArray {
    const { c, work } = this
    work.set(this.room)
    const subs = turning ? 3 : 1
    if (subs === 1) this.drawCube(work, t, state, turning, hold)
    else {
      // Motion blur: the turn moves while the shutter is open.
      const sum = new Float32Array(work.length)
      for (let s = 0; s < subs; s++) {
        work.set(this.room)
        this.drawCube(work, t, state, { move: turning!.move, part: Math.min(1, turning!.part + s * 0.05) }, hold)
        for (let i = 0; i < sum.length; i++) sum[i] += work[i] / subs
      }
      work.set(sum)
    }
    for (let n = 0; n < c.blur; n++) this.soften(work)
    const at = Math.floor(this.dice.next() * 65536)
    // Auto exposure drifts a little.
    const gain = c.light * (1 + 0.05 * this.wave(20, t, 0.4))
    const g = [gain * c.cast[0], gain * c.cast[1], gain * c.cast[2]]
    for (let i = 0, j = 0, n = at; i < work.length; i += 3, j += 4) {
      for (let k = 0; k < 3; k++) this.rgba[j + k] = work[i + k] * g[k] + this.grain[(n = (n * 5 + 1) & 65535)] * c.grain
      this.rgba[j + 3] = 255
    }
    return this.rgba
  }

  private soften(buf: Float32Array) {
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = (y * W + x) * 3
      for (let k = 0; k < 3; k++) buf[i + k] = (buf[i + k] * 2 + buf[i + k - 3] + buf[i + k + 3] + buf[i + k - W * 3] + buf[i + k + W * 3]) / 6
    }
  }

  private drawCube(buf: Float32Array, t: number, state: State, turning: { move: Move; part: number } | undefined, hold: Hold) {
    const { c } = this
    const f = Math.max(W, H) * 0.9 * c.zoom
    const r = this.orientation(t, hold)
    const unit = H * 0.155 * (1 + 0.09 * c.trouble * this.wave(3, t))
    const z0 = f / unit
    const ox = (W * (0.03 * c.trouble + 0.01) * this.wave(4, t)) / unit
    const oy = (H * 0.05 + H * (0.05 * c.trouble + 0.01) * this.wave(5, t)) / unit
    const cam = (p: Vec): Vec => [ox + r[0] * p[0] + r[1] * p[1] + r[2] * p[2], oy + r[3] * p[0] + r[4] * p[1] + r[5] * p[2], z0 + r[6] * p[0] + r[7] * p[1] + r[8] * p[2]]
    const flat = (p: Vec): P2 => [W / 2 + (f * p[0]) / p[2], H / 2 + (f * p[1]) / p[2]]
    const turn = turning && turnOf(turning.move)
    const twist = (p: Vec, moves: boolean): Vec => {
      if (!moves || !turn) return p
      const a = turn.quarters * (Math.PI / 2) * turning!.part
      const [i, j] = turn.axis === 0 ? [1, 2] : turn.axis === 1 ? [2, 0] : [0, 1]
      const o: [number, number, number] = [p[0], p[1], p[2]]
      o[i] = p[i] * Math.cos(a) - p[j] * Math.sin(a)
      o[j] = p[i] * Math.sin(a) + p[j] * Math.cos(a)
      return o
    }
    const quads: { depth: number; pts: P2[]; col: number[] }[] = []
    const lamp: Vec = [0.25, -0.85, -0.46]
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      const pos: Vec = [x, y, z]
      const moves = !!turn && turn.layers.includes(pos[turn.axis])
      for (const face of FACES) {
        const n = NORMALS[face]
        const axes = ([0, 1, 2] as const).filter((k) => n[k] === 0)
        const corner = (a: number, b: number, h: number): Vec => {
          const p: [number, number, number] = [x + n[0] * 0.5, y + n[1] * 0.5, z + n[2] * 0.5]
          p[axes[0]] += a * h; p[axes[1]] += b * h
          return cam(twist(p, moves))
        }
        const mid = corner(0, 0, 0)
        const cn = twist(n, moves)
        const dir: Vec = [r[0] * cn[0] + r[1] * cn[1] + r[2] * cn[2], r[3] * cn[0] + r[4] * cn[1] + r[5] * cn[2], r[6] * cn[0] + r[7] * cn[1] + r[8] * cn[2]]
        if (mid[0] * dir[0] + mid[1] * dir[1] + mid[2] * dir[2] >= 0) continue
        const shade = 0.62 + 0.5 * Math.max(0, dir[0] * lamp[0] + dir[1] * lamp[1] + dir[2] * lamp[2])
        const ring = (h: number): P2[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => flat(corner(a, b, h)))
        const middle = cam(twist(pos, moves))[2]
        quads.push({ depth: middle, pts: ring(0.5), col: [38 * shade, 38 * shade, 40 * shade] })
        const i = SLOTS.findIndex((s) => s.face === face && s.pos[0] === x && s.pos[1] === y && s.pos[2] === z)
        if (i >= 0) {
          let col = PAINT[FACES[Math.floor(state[i] / 9)]].map((v) => v * shade)
          // Glare slides over stickers as the cube tilts.
          const shine = Math.max(0, this.wave(i % 17, t, 0.8) - 0.72) * 2.4 * c.trouble
          col = col.map((v) => v + (250 - v) * Math.min(0.8, shine))
          quads.push({ depth: middle - 0.01, pts: ring(0.475), col })
        }
      }
    }
    quads.sort((a, b) => b.depth - a.depth)
    for (const q of quads) this.poly(buf, q.pts, q.col, 1)
    this.drawHands(buf, t, cam, flat, f, turning?.move[0])
  }

  /** Fingers come around from both sides and rest on the side facing the camera. */
  private drawHands(buf: Float32Array, t: number, cam: (p: Vec) => Vec, flat: (p: Vec) => P2, f: number, busy?: string) {
    const { c } = this
    // Hands stay put when the cube is held another way up, so work from the camera's side of things.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        if ((i + 1) / 3 > c.fingers + 0.34) continue
        const y = (0.95 - i * 0.95) + 0.2 * this.wave(8 + i + side, t, 0.7)
        const reach = 1.5 - c.fingers * (0.55 + 0.35 * this.wave(11 + i * 2 + side, t, 0.6)) - (busy === (side > 0 ? 'R' : 'L') && i === 0 ? 0.5 : 0)
        const knuckle: Vec = [side * 2.35, y - 0.2, -1.2], tip: Vec = [side * Math.max(0.35, reach), y, -1.72]
        this.capsule(buf, cam(knuckle), cam(tip), 0.3, flat, f)
      }
      this.capsule(buf, cam([side * 2.5, 0.8, -0.4]), cam([side * 2.7, -1.6, 0.2]), 0.75, flat, f)
    }
  }

  private capsule(buf: Float32Array, a: Vec, b: Vec, radius: number, flat: (p: Vec) => P2, f: number) {
    const [ax, ay] = flat(a), [bx, by] = flat(b)
    const ra = (radius * f) / a[2], rb = (radius * f) / b[2]
    const ang = Math.atan2(by - ay, bx - ax)
    const pts: P2[] = []
    for (let i = 0; i <= 8; i++) pts.push([bx + rb * Math.cos(ang - Math.PI / 2 + (i * Math.PI) / 8), by + rb * Math.sin(ang - Math.PI / 2 + (i * Math.PI) / 8)])
    for (let i = 0; i <= 8; i++) pts.push([ax + ra * Math.cos(ang + Math.PI / 2 + (i * Math.PI) / 8), ay + ra * Math.sin(ang + Math.PI / 2 + (i * Math.PI) / 8)])
    this.poly(buf, pts, this.skin, 1)
    // A lit strip along the finger.
    this.poly(buf, [[ax, ay - ra * 0.5], [bx, by - rb * 0.5], [bx, by + rb * 0.1], [ax, ay + ra * 0.1]], this.skin.map((v) => Math.min(255, v * 1.12)), 1)
  }
}

export const conditions = (seed: number, trouble: number): Conditions => {
  const d = new Dice(seed * 104729 + 5)
  const warm = (d.next() - 0.5) * 0.36 * trouble
  const shirts: [number, number, number][] = [[52, 54, 60], [228, 228, 226], [150, 32, 40], [40, 70, 140], [120, 120, 118], [30, 90, 60]]
  return {
    seed, trouble,
    fingers: 0.35 + 0.5 * trouble * d.next() + 0.1 * trouble,
    cast: [1 + warm, 1, 1 - warm],
    light: 1 - 0.45 * trouble * d.next(),
    grain: 2 + 9 * trouble * d.next(),
    blur: 1 + Math.round(2 * trouble * d.next()),
    zoom: 1 + (d.next() - 0.5) * 0.3 * trouble,
    lean: 0.52 + (d.next() - 0.5) * 0.5 * trouble,
    shirt: shirts[Math.floor(d.next() * shirts.length)],
  }
}
