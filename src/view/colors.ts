import type { Face } from '../cube/cube.ts'

/** Your cube as you hold it to solve: white cross down, yellow up, green in front. */
export const COLORS: Record<Face, string> = {
  U: '#ffd60a',
  D: '#f4f4f2',
  F: '#0fb257',
  B: '#1764e8',
  R: '#ff7a00',
  L: '#e3232c',
}
export const COLOR_NAMES: Record<Face, string> = { U: 'yellow', D: 'white', F: 'green', B: 'blue', R: 'orange', L: 'red' }
/** Stickers that don't matter for the case being shown. */
export const MUTED = '#3b3b3b'
export const PLASTIC = '#050505'
export const GO = '#38ff8b'
export const WRONG = '#ff2b2b'
