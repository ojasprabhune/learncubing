import { invertAlg, parseAlg, simplify } from '../cube/alg.ts'
import type { F2LSlot } from '../cube/cases.ts'
import { collSignature, f2lSolved, solvedUpToTopTurn, topOriented } from '../cube/cases.ts'
import { applyMoves, NORMALS, slotAt, SOLVED, stateBefore, upright, type Move, type State } from '../cube/cube.ts'
import { isJustUndo } from '../cube/frames.ts'
import { chunk } from '../cube/chunks.ts'
import { effort, solve } from '../cube/solver.ts'
import { CASE_BY_ID, type CubeCase } from '../data/index.ts'
import { pickOne, seeded } from './random.ts'

/** One case inside a problem. */
export interface Part {
  caseId: string
  /** F2L cases can go into any slot. Front right if left out. */
  slot?: F2LSlot
  /** Your own algorithm, if you swapped it. */
  alg?: string
}

export interface ProblemSpec {
  /** Decides every random choice, so the same spec always gives the same problem. */
  seed: string
  parts: Part[]
}

export interface Step extends Part {
  /** Top turn to line the case up, then the algorithm. */
  align: Move[]
  moves: Move[]
  /** The cube when this step begins. */
  start: State
}

export interface Problem extends ProblemSpec {
  setup: Move[]
  steps: Step[]
  /** Last turn of the top layer, if one is needed. */
  finish: Move[]
}

const TOP_TURNS: Move[][] = [[], ['U'], ['U2'], ["U'"]]

export function algFor(part: Part): Move[] {
  if (part.alg) return closeGrip(parseAlg(part.alg))
  const c = CASE_BY_ID.get(part.caseId) as CubeCase
  return closeGrip(parseAlg(part.slot && part.slot !== 'FR' ? c.slots![part.slot] : c.alg))
}

const TOP = slotAt(NORMALS.U, NORMALS.U)

/** Some algorithms stop with the cube tipped over. Tip it back so the last layer is on top again. */
function closeGrip(moves: Move[]): Move[] {
  const end = applyMoves(SOLVED, moves)
  if (end[TOP] === TOP) return moves
  const fix = ["x'", 'x', "z'", 'z', 'x2'].find((r) => applyMoves(end, [r])[TOP] === TOP)
  return fix ? [...moves, fix] : moves
}

const sideways = new Map<string, number[]>()
/** The quarter turns of the top after which a last-layer case looks just the same, and the same algorithm works. */
function sameAfter(part: Part, moves: Move[]): number[] {
  const { set } = CASE_BY_ID.get(part.caseId)!
  if (set !== 'oll' && set !== 'pll' && set !== 'coll') return [0]
  const key = `${set} ${moves.join(' ')}`
  let turns = sideways.get(key)
  if (!turns) {
    const start = stateBefore(invertAlg(moves))
    turns = [0, 1, 2, 3].filter((t) => {
      const end = upright(applyMoves(start, [...TOP_TURNS[t], ...moves]))
      return set === 'pll' ? solvedUpToTopTurn(end) : f2lSolved(end) && topOriented(end) && (set === 'oll' || collSignature(end) === collSignature(SOLVED))
    })
    sideways.set(key, turns)
  }
  return turns
}
/**
 * The turn you'd make to line a case up. A symmetric case works from more than one
 * side, and the side you pick decides what comes next. So always take the same one:
 * no turn if it's already lined up, and U rather than U' if it's sideways.
 */
export function usualTurn(part: Part, turn: Move[]): Move[] {
  const at = turnIndex(turn)
  const all = sameAfter(part, algFor(part)).map((t) => (at + t) % 4)
  return TOP_TURNS[[0, 1, 3, 2].find((t) => all.includes(t))!]
}

/** Everything except the setup: which way round each case appears, and the cube at each step. */
export function layOut(spec: ProblemSpec, turns?: number[]): Omit<Problem, 'setup'> {
  const random = seeded(spec.seed)
  const next = () => (turns ? TOP_TURNS[turns.shift() ?? 0] : pickOne(TOP_TURNS, random))
  const lineUp = (part: Part) => (turns ? next() : usualTurn(part, next()))
  const plan = spec.parts.map((part) => ({ ...part, align: lineUp(part), moves: algFor(part) }))
  const finish = next()
  let state = stateBefore(invertAlg([...plan.flatMap((p) => [...p.align, ...p.moves]), ...finish]))
  const steps = plan.map((p): Step => {
    const start = state
    state = applyMoves(state, [...p.align, ...p.moves])
    return { ...p, start }
  })
  return { ...spec, steps, finish }
}

/** A comfortable set of face turns from a solved cube to this position. */
export function setupFor(state: State, steps: Pick<Step, 'align' | 'moves'>[], seed: string, effortBudget = 100_000): Move[] {
  const random = seeded(seed + '/setup')
  const only = steps.length === 1 ? steps[0].moves : null
  const accept = (solution: Move[]) => solution.length > 0 && !(only && isJustUndo(invertAlg(solution), only))
  const options = only ? { want: 12, slack: 2, budget: effortBudget } : { want: 3, slack: 1, budget: 60_000 }
  let answers = solve(state, { ...options, accept, random })
  if (!answers.length) answers = solve(state, { budget: 3_000_000, maxLength: 24, accept, random })
  return simplify(answers.map((a) => invertAlg(a)).reduce((a, b) => (effort(b) < effort(a) ? b : a)))
}

export function buildProblem(spec: ProblemSpec, table?: SetupTable): Problem {
  const laid = layOut(spec)
  return { ...laid, setup: (table && readySetup(table, laid)) ?? setupFor(laid.steps[0].start, laid.steps, spec.seed) }
}

/** Setups worked out ahead of time by scripts/setups.ts, for every single-case problem. */
export type SetupTable = Record<string, string[]>

const LETTERS = ['U', 'R', 'F', 'D', 'L', 'B'].flatMap((f) => [f, f + '2', f + "'"])
export const packMoves = (moves: readonly Move[]) => moves.map((m) => String.fromCharCode(97 + LETTERS.indexOf(m))).join('')
export const unpackMoves = (text: string): Move[] => [...text].map((ch) => LETTERS[ch.charCodeAt(0) - 97])

export const tableKey = (part: Part) => (part.slot && part.slot !== 'FR' ? `${part.caseId}/${part.slot}` : part.caseId)
const turnIndex = (turn: readonly Move[]) => TOP_TURNS.findIndex((t) => t.join() === turn.join())

function readySetup(table: SetupTable, { steps, finish }: Pick<Problem, 'steps' | 'finish'>): Move[] | undefined {
  // Your own algorithm can leave the rest of the cube differently, so the table doesn't apply.
  if (steps.length !== 1 || steps[0].alg) return undefined
  const text = table[tableKey(steps[0])]?.[turnIndex(steps[0].align) * 4 + turnIndex(finish)]
  return text ? unpackMoves(text) : undefined
}

/**
 * A step the way you'd really turn it, in pieces. If the algorithm itself begins by
 * turning the top, that and the turn that lines the case up are one turn, or none.
 */
export function stepMoves({ align, moves }: Pick<Step, 'align' | 'moves'>): Move[][] {
  const [first, ...rest] = chunk(moves)
  if (!align.length) return [first, ...rest]
  if (first[0][0] !== 'U') return [align, first, ...rest]
  return [[...simplify([...align, first[0]]), ...first.slice(1)], ...rest].filter((g) => g.length)
}
