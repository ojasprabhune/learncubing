// Where the real cube is, as seen by the camera.
//
// Camera axes: x right in the unmirrored picture, y down, z away from the lens.

import { NORMALS, SLOTS, type Face, type Vec } from '../cube/cube.ts'

export type Mat = Float64Array // 3x3, row by row

export interface Pose {
  /** Turns cube directions into camera directions. */
  r: Mat
  /** Picture position of the cube's middle, in pixels. */
  u: number
  v: number
  /** Pixels per small-cube width at the cube's middle. */
  s: number
}

export interface Lens { width: number; height: number; f: number }
/** Laptop webcams see roughly 60 degrees across. Being off by a bit barely matters. */
export const lensFor = (width: number, height: number): Lens => ({ width, height, f: Math.max(width, height) * 0.9 })

export const mul = (a: Mat, b: Mat): Mat => {
  const o = new Float64Array(9)
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]
  return o
}

/** Rotation by a vector: its direction is the axis and its length the angle in radians. */
export function spin(x: number, y: number, z: number): Mat {
  const a = Math.hypot(x, y, z)
  if (a < 1e-9) return Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1)
  const [i, j, k] = [x / a, y / a, z / a]
  const c = Math.cos(a), s = Math.sin(a), t = 1 - c
  return Float64Array.of(t * i * i + c, t * i * j - s * k, t * i * k + s * j, t * i * j + s * k, t * j * j + c, t * j * k - s * i, t * i * k - s * j, t * j * k + s * i, t * k * k + c)
}

/** The angle between two orientations, in radians. */
export function angleBetween(a: Mat, b: Mat): number {
  let tr = 0
  for (let i = 0; i < 9; i++) tr += a[i] * b[i]
  return Math.acos(Math.min(1, Math.max(-1, (tr - 1) / 2)))
}

/** Which side points at the camera and which points up. */
export interface Hold { toward: Face; up: Face }
/** How you hold it to solve, seen from the other side. */
export const NORMAL_HOLD: Hold = { toward: 'B', up: 'U' }

const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

/** How far the top leans toward the camera when the cube is held level below it. */
const LEAN = 0.52

export function holdMatrix({ toward, up }: Hold, lean = LEAN): Mat {
  const back = NORMALS[toward].map((v) => -v) as unknown as Vec // away from the camera
  const down = NORMALS[up].map((v) => -v) as unknown as Vec
  const right = cross(down, back)
  const level = Float64Array.of(...right, ...down, ...back)
  return mul(spin(lean, 0, 0), level)
}

export const homePose = (lens: Lens, hold: Hold): Pose => ({ r: holdMatrix(hold), u: lens.width / 2, v: lens.height * 0.55, s: lens.height * 0.155 })

/** Five spots on each sticker, clear of its edges. */
export const SPOTS = 5
const OFF = [[0, 0], [-0.27, -0.27], [0.27, -0.27], [-0.27, 0.27], [0.27, 0.27]]
const points = new Float64Array(54 * SPOTS * 3)
export const NORMAL = new Float64Array(54 * 3)
/** Just past each outer edge of each face: slot, x, y, z, and the face over the edge. */
export const OUTSIDE: { slot: number; p: Vec; past: Vec }[] = []
SLOTS.forEach((slot, i) => {
  const n = slot.normal
  const flat = ([0, 1, 2] as const).filter((k) => n[k] === 0)
  NORMAL.set(n, i * 3)
  OFF.forEach(([a, b], j) => {
    const p = [slot.pos[0] + n[0] / 2, slot.pos[1] + n[1] / 2, slot.pos[2] + n[2] / 2]
    p[flat[0]] += a
    p[flat[1]] += b
    points.set(p, (i * SPOTS + j) * 3)
  })
  for (const k of flat) {
    if (slot.pos[k] === 0) continue
    const p: [number, number, number] = [slot.pos[0] + n[0] / 2, slot.pos[1] + n[1] / 2, slot.pos[2] + n[2] / 2]
    p[k] = slot.pos[k] * 1.78
    const past: [number, number, number] = [0, 0, 0]
    past[k] = slot.pos[k]
    OUTSIDE.push({ slot: i, p, past })
  }
})
export const POINTS = points

/** How squarely each of the six sides faces the camera, 0 when it can't be seen. Order as in NORMAL_AXES. */
export function facing(lens: Lens, pose: Pose, n: Vec): number {
  const { r, s } = pose
  const z0 = lens.f / s
  const x0 = (pose.u - lens.width / 2) / s, y0 = (pose.v - lens.height / 2) / s
  // From the lens to the middle of that side.
  const c = [n[0] * 1.5, n[1] * 1.5, n[2] * 1.5]
  const px = x0 + r[0] * c[0] + r[1] * c[1] + r[2] * c[2]
  const py = y0 + r[3] * c[0] + r[4] * c[1] + r[5] * c[2]
  const pz = z0 + r[6] * c[0] + r[7] * c[1] + r[8] * c[2]
  const nx = r[0] * n[0] + r[1] * n[1] + r[2] * n[2], ny = r[3] * n[0] + r[4] * n[1] + r[5] * n[2], nz = r[6] * n[0] + r[7] * n[1] + r[8] * n[2]
  return Math.max(0, -(px * nx + py * ny + pz * nz) / Math.hypot(px, py, pz))
}

/** Part of the way from one pose to another. */
export function blend(a: Pose, b: Pose, part: number, sizePart = part): Pose {
  // Average the matrices, then square them up again. Fine for the small steps used here.
  const m = a.r.map((v, i) => v + (b.r[i] - v) * part)
  const len = (i: number) => Math.hypot(m[i], m[i + 1], m[i + 2])
  const l0 = len(0)
  for (let k = 0; k < 3; k++) m[k] /= l0
  const dot = m[0] * m[3] + m[1] * m[4] + m[2] * m[5]
  for (let k = 0; k < 3; k++) m[3 + k] -= dot * m[k]
  const l1 = len(3)
  for (let k = 0; k < 3; k++) m[3 + k] /= l1
  m[6] = m[1] * m[5] - m[2] * m[4]
  m[7] = m[2] * m[3] - m[0] * m[5]
  m[8] = m[0] * m[4] - m[1] * m[3]
  return { r: m, u: a.u + (b.u - a.u) * part, v: a.v + (b.v - a.v) * part, s: a.s * (b.s / a.s) ** sizePart }
}

export function project(lens: Lens, pose: Pose, x: number, y: number, z: number): [number, number] {
  const { r, s } = pose
  const z0 = lens.f / s
  const k = lens.f / (z0 + r[6] * x + r[7] * y + r[8] * z)
  const cx = lens.width / 2, cy = lens.height / 2
  return [cx + ((pose.u - cx) / s + r[0] * x + r[1] * y + r[2] * z) * k, cy + ((pose.v - cy) / s + r[3] * x + r[4] * y + r[5] * z) * k]
}
