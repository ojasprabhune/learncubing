// What the cube's colors look like through this camera, in this light.

import { FACES, type Face } from '../cube/cube.ts'

/** A color as the share of red and of green, plus how bright it is. Shares barely change in shadow. */
export interface Shade {
  r: number
  g: number
  /** Spread of the shares: variance of r, variance of g, and how they move together. */
  rr: number
  gg: number
  rg: number
  light: number
  spread: number
}
export type Palette = Shade[] // in FACES order

const wide = (r: number, g: number, light: number, sd = 0.05): Shade => ({ r, g, rr: sd * sd, gg: sd * sd, rg: 0, light, spread: 0.25 })
const TYPICAL: Record<Face, Shade> = {
  U: wide(0.44, 0.42, 0.65), D: wide(0.335, 0.335, 0.7, 0.03), F: wide(0.16, 0.54, 0.4), B: wide(0.13, 0.3, 0.4), R: wide(0.59, 0.28, 0.5), L: wide(0.68, 0.15, 0.32),
}
/** A guess, good enough to find the cube before it has been learned. */
export const typicalPalette = (): Palette => FACES.map((f) => ({ ...TYPICAL[f] }))

export const COLORS_N = 6
// Pixels are grouped by share of red, share of green, and brightness. Grouping by
// plain red, green and blue is too coarse for colors in shadow.
const SHARE = 128
const LIGHTS = 8
const BINS = SHARE * SHARE * LIGHTS
export const binOf = (r: number, g: number, b: number) => {
  const k = (SHARE - 0.01) / (r + g + b + 1)
  return ((((r * k) | 0) * SHARE + ((g * k) | 0)) * LIGHTS) | (Math.max(r, g, b) >> 5)
}

/** How likely a sticker spot is hidden by a finger, or washed out by a reflection. */
const HIDDEN = 0.22

/**
 * For every possible pixel color: how well it fits each cube color, allowing for
 * something being in the way. Also how sure we are that it is that color at all.
 */
export class ColorTable {
  /** log fit, [bin * 6 + color] */
  fit = new Float32Array(BINS * COLORS_N)
  /** 0 to 1, [bin * 6 + color] */
  sure = new Float32Array(BINS * COLORS_N)
  palette: Palette

  constructor(palette: Palette) {
    this.palette = palette
    this.build(palette)
  }

  build(palette: Palette) {
    this.palette = palette
    const pre = palette.map((c) => {
      const det = Math.max(1e-10, c.rr * c.gg - c.rg * c.rg)
      return { ...c, irr: c.gg / det, igg: c.rr / det, irg: -c.rg / det, k: Math.log(1 / (2 * Math.PI * Math.sqrt(det)) / (Math.sqrt(2 * Math.PI) * c.spread)) }
    })
    const like = new Float64Array(COLORS_N)
    for (let bin = 0; bin < BINS; bin++) {
      const r = (Math.floor(bin / (SHARE * LIGHTS)) + 0.5) / SHARE, g = ((Math.floor(bin / LIGHTS) % SHARE) + 0.5) / SHARE
      if (r + g > 1.02) continue // no such color
      const light = ((bin % LIGHTS) + 0.5) / LIGHTS
      const sum = (light * 255) / Math.max(r, g, 1 - r - g)
      // Dark pixels have noisy color, so trust them less.
      const soft = 1 / (1 + (40 / sum) ** 2 * 4)
      let total = 0
      for (let c = 0; c < COLORS_N; c++) {
        const p = pre[c]
        const dr = r - p.r, dg = g - p.g, dl = (light - p.light) / p.spread
        like[c] = Math.exp(p.k - 0.5 * soft * (dr * dr * p.irr + dg * dg * p.igg + 2 * dr * dg * p.irg) - 0.5 * dl * dl)
        total += like[c]
      }
      // Skin and gray clothes are the usual things in the way, then anything at all.
      const skin = 60 * Math.exp(-0.5 * (((r - 0.43) / 0.035) ** 2 + ((g - 0.315) / 0.02) ** 2))
      const other = 2.2 + skin
      for (let c = 0; c < COLORS_N; c++) {
        this.fit[bin * COLORS_N + c] = Math.log(((1 - HIDDEN) * like[c] + HIDDEN * other) / other)
        this.sure[bin * COLORS_N + c] = like[c] / (total + other)
      }
    }
  }
}

/** What a color would look like under this light, judging by how white looks. */
export function relight(c: { r: number; g: number }, white: { r: number; g: number }): { r: number; g: number } {
  const typical = TYPICAL.D
  const R = c.r * (white.r / typical.r), G = c.g * (white.g / typical.g), B = (1 - c.r - c.g) * ((1 - white.r - white.g) / (1 - typical.r - typical.g))
  const sum = R + G + B
  return { r: R / sum, g: G / sum }
}

/** Learn one color from pixels known to be that color, ignoring the odd reflection or finger. */
export function learnShade(pixels: readonly (readonly [number, number, number])[], near0: { r: number; g: number }, floor = 0.012): Shade | null {
  if (pixels.length < 20) return null
  const share = pixels.map(([R, G, B]) => { const sum = R + G + B + 1; return [R / sum, G / sum, Math.max(R, G, B) / 255] as const })
  // Fingers form a cluster of their own. Pick the cluster that is both crowded and close to what this color should be.
  let r = near0.r, g = near0.g, most = 0
  for (let i = 0; i < share.length; i += Math.ceil(share.length / 160)) {
    const p = share[i]
    let crowd = 0
    for (let j = 0; j < share.length; j += Math.ceil(share.length / 300)) if (Math.hypot(share[j][0] - p[0], share[j][1] - p[1]) < 0.03) crowd++
    const off = Math.hypot(p[0] - near0.r, p[1] - near0.g) / 0.06
    const worth = crowd * Math.exp(-0.5 * off * off)
    if (worth > most) { most = worth; r = p[0]; g = p[1] }
  }
  if (!most) return null
  let near = share
  for (const reach of [0.05, 0.04]) {
    const kept = share.filter((p) => Math.hypot(p[0] - r, p[1] - g) < reach)
    if (kept.length < 10) return null
    near = kept
    r = near.reduce((a, p) => a + p[0], 0) / near.length
    g = near.reduce((a, p) => a + p[1], 0) / near.length
  }
  const v = (f: (p: readonly [number, number, number]) => number) => near.reduce((a, p) => a + f(p), 0) / near.length
  const light = v((p) => p[2])
  return {
    r, g,
    // Tomorrow's light won't be identical, so leave some room.
    rr: v((p) => (p[0] - r) ** 2) + floor ** 2, gg: v((p) => (p[1] - g) ** 2) + floor ** 2, rg: v((p) => (p[0] - r) * (p[1] - g)),
    light, spread: Math.max(0.16, Math.sqrt(v((p) => (p[2] - light) ** 2)) * 1.5),
  }
}

/** How far apart two learned colors are, in spreads. Under about 3, they'd be mixed up. */
export function apart(a: Shade, b: Shade): number {
  const dr = a.r - b.r, dg = a.g - b.g
  const rr = (a.rr + b.rr) / 2, gg = (a.gg + b.gg) / 2, rg = (a.rg + b.rg) / 2
  const det = rr * gg - rg * rg
  return Math.sqrt((dr * dr * gg + dg * dg * rr - 2 * dr * dg * rg) / det)
}
