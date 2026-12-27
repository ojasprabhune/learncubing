// A made-up webcam recording for the browser tests: someone holds a solved cube
// four ways, then follows one setup, perhaps with a wrong turn along the way.
// Needs ffmpeg. Built once and kept in .cache.

import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs'
import { invertMove } from '../../src/cube/alg.ts'
import { applyMove, SOLVED, type Move } from '../../src/cube/cube.ts'
import { HOLDS } from '../../src/vision/learn.ts'
import { conditions, Film } from './film.ts'

const FPS = 15
/** Chrome plays a motion-JPEG file at 30 a second, so every picture goes in twice. */
const REPEAT = 2
const HOLD_SECONDS = 6
const TURN_GAP = 3.5

export const hasFfmpeg = () => spawnSync('ffmpeg', ['-version']).status === 0

export interface Script {
  moves: readonly Move[]
  /** Start with the cube held four ways, as when learning its colors. */
  holds?: boolean
  /** Turn this many turns in, do the wrong way round, then undo it. */
  slipAt?: number
}

export function videoPath(script: Script, seed = 8, trouble = 0.3): string {
  const sources = ['./film.ts', './video.ts', '../../src/vision/learn.ts'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join()
  const key = createHash('sha1').update(JSON.stringify([script, seed, trouble, sources])).digest('hex').slice(0, 12)
  return new URL(`../../.cache/camera-${key}.mjpeg`, import.meta.url).pathname
}

/** The seconds each listed turn starts at, and the whole length. */
export function timeline(script: Script) {
  const lead = script.holds ? HOLDS.length * HOLD_SECONDS : 0
  const setupStart = lead + 12
  const turns: { move: Move; at: number; listed: number | null }[] = []
  let t = setupStart
  script.moves.forEach((m, i) => {
    if (i === script.slipAt) {
      const wrong = invertMove(m)
      // The wrong way round, then undone, then the real turn.
      turns.push({ move: wrong, at: t, listed: null })
      t += TURN_GAP
      turns.push({ move: m, at: t, listed: null })
      t += TURN_GAP
      turns.push({ move: m, at: t, listed: i })
      t += TURN_GAP
      return
    }
    turns.push({ move: m, at: t, listed: i })
    t += TURN_GAP
  })
  return { setupStart, turns, length: t + 3 }
}

export async function makeVideo(script: Script, seed = 8, trouble = 0.3): Promise<string> {
  const out = videoPath(script, seed, trouble)
  if (existsSync(out)) return out
  mkdirSync(new URL('../../.cache/', import.meta.url), { recursive: true })
  const partial = `${out}.partial`
  const film = new Film(conditions(seed, trouble))
  const { turns, length } = timeline(script)
  const ffmpeg = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '640x360', '-r', String(FPS * REPEAT), '-i', '-', '-c:v', 'mjpeg', '-pix_fmt', 'yuvj420p', '-q:v', '3', '-bitexact', '-f', 'mjpeg', partial], { stdio: ['pipe', 'inherit', 'inherit'] })
  const finished = new Promise<void>((resolve, reject) => { ffmpeg.on('exit', (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg stopped with ${c}`)))) })
  let state = SOLVED
  let next = 0
  for (let n = 0; n < length * FPS; n++) {
    const t = n / FPS
    while (next < turns.length && t >= turns[next].at + (turns[next].move.endsWith('2') ? 0.6 : 0.45)) state = applyMove(state, turns[next++].move)
    const turning = next < turns.length && t >= turns[next].at ? { move: turns[next].move, part: Math.min(1, (t - turns[next].at) / (turns[next].move.endsWith('2') ? 0.6 : 0.45)) } : undefined
    const hold = script.holds && t < HOLDS.length * HOLD_SECONDS ? HOLDS[Math.floor(t / HOLD_SECONDS)] : undefined
    const px = Buffer.from(film.shoot(t, state, turning, hold))
    for (let r = 0; r < REPEAT; r++) if (!ffmpeg.stdin.write(px)) await new Promise((res) => ffmpeg.stdin.once('drain', res))
  }
  ffmpeg.stdin.end()
  await finished
  renameSync(partial, out)
  return out
}
