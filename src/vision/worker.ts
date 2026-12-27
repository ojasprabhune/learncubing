// The camera work happens here, so the cube on screen never stutters.
// Pictures come in and answers go out. Nothing leaves the computer.

import type { Move } from '../cube/cube.ts'
import { ColorTable, type Palette } from './colors.ts'
import { Learner, type Lesson } from './learn.ts'
import { Picture } from './look.ts'
import { lensFor } from './pose.ts'
import { Tracker, type Report } from './tracker.ts'

export type ToWorker =
  | { kind: 'learn' }
  | { kind: 'follow'; moves: Move[]; palette: Palette; from: number }
  | { kind: 'frame'; pixels: Uint8ClampedArray; width: number; height: number }
export type FromWorker =
  | { kind: 'lesson'; lesson: Lesson; palette: Palette | null }
  | { kind: 'report'; report: Report }
  | { kind: 'idle' }

/** The middle of the picture, where the cube is held. */
export const areaOf = (width: number, height: number) => ({ x: width * 0.156, y: 0, w: width * 0.6875, h: height })

let learner: Learner | null = null
let tracker: Tracker | null = null
let palette: Palette | null = null

self.onmessage = ({ data }: MessageEvent<ToWorker>) => {
  if (data.kind === 'learn') { learner = null; tracker = null }
  else if (data.kind === 'follow') { palette = data.palette; learner = null; tracker = null; moves = data.moves; from = data.from }
  else {
    const { width, height } = data
    const lens = lensFor(width, height)
    const picture = new Picture(data.pixels, width, height, areaOf(width, height))
    if (!tracker && palette && moves) tracker = new Tracker(lens, new ColorTable(palette), moves, undefined, from)
    if (tracker) { post({ kind: 'report', report: tracker.frame(picture) }); return }
    if (!palette) {
      learner ??= new Learner(lens)
      const lesson = learner.frame(picture)
      post({ kind: 'lesson', lesson, palette: learner.done ? learner.colors : null })
      if (learner.done) palette = learner.colors
      return
    }
    post({ kind: 'idle' })
  }
}
let moves: Move[] | null = null
let from = 0
const post = (m: FromWorker) => (self as unknown as Worker).postMessage(m)
