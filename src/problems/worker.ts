import { applyMoves, SOLVED, type Move } from '../cube/cube.ts'
import { invertAlg } from '../cube/alg.ts'
import { prepareSolver, solve, stateOf } from '../cube/solver.ts'
import { buildProblem, type Problem, type ProblemSpec, type SetupTable } from './problem.ts'
import { shuffled } from './random.ts'

export type Request = { id: number } & ({ kind: 'problem'; spec: ProblemSpec } | { kind: 'scramble' } | { kind: 'warm' })
export type Reply = { id: number; problem?: Problem; scramble?: Move[]; error?: string }

const table: Promise<SetupTable> = import('../data/setups.json').then((m) => (m.default as unknown as { setups: SetupTable }).setups)

function parity(p: number[]) {
  let n = 0
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) n++
  return n % 2
}

/** Every position equally likely, like competition scrambles. */
function scramble(): Move[] {
  const r = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32
  const cp = shuffled([0, 1, 2, 3, 4, 5, 6, 7], r)
  let ep = shuffled([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], r)
  if (parity(cp) !== parity(ep)) ep = [ep[1], ep[0], ...ep.slice(2)]
  const co = cp.map(() => Math.floor(r() * 3))
  const eo = ep.map(() => Math.floor(r() * 2))
  co[7] = (3 - (co.slice(0, 7).reduce((a, b) => a + b) % 3)) % 3
  eo[11] = eo.slice(0, 11).reduce((a, b) => a ^ b)
  const state = stateOf({ cp, co, ep, eo })
  const moves = invertAlg(solve(state, { budget: 60_000, random: r })[0])
  if (applyMoves(SOLVED, moves).some((v, i) => v !== state[i])) throw new Error('scramble check failed')
  return moves
}

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  const reply = (r: Omit<Reply, 'id'>) => self.postMessage({ id: data.id, ...r } satisfies Reply)
  try {
    if (data.kind === 'warm') { prepareSolver(); reply({}) }
    else if (data.kind === 'scramble') reply({ scramble: scramble() })
    else reply({ problem: buildProblem(data.spec, await table) })
  } catch (e) {
    reply({ error: String(e) })
  }
}
