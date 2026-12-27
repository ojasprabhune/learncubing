import { readFileSync } from 'node:fs'
import { emptyProgress } from '../../src/course/progress.ts'
import { lessonProblems } from '../../src/course/session.ts'
import { buildProblem, type SetupTable } from '../../src/problems/problem.ts'
import type { Script } from '../vision/video.ts'

/** The first problem of the first Y perm lesson, the one a visitor lands on. */
export function firstSetup() {
  const table = (JSON.parse(readFileSync(new URL('../../src/data/setups.json', import.meta.url), 'utf8')) as { setups: SetupTable }).setups
  return buildProblem(lessonProblems(emptyProgress(), 'pll-y', 0)[0], table).setup
}

export const scripts = (): Record<'clean' | 'slip' | 'learn', Script> => {
  const moves = firstSetup()
  return { /** The first five turns of the setup the page asks for. */
    clean: { moves: moves.slice(0, 5) }, /** Short on purpose: one turn right, a quarter turn the wrong way, then it's undone. */
    slip: { moves: moves.slice(0, 3), slipAt: 1 }, learn: { moves: [], holds: true } }
}
