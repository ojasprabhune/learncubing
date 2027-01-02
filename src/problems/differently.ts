// What you'd really have met if you solved one step another way.
import { invertAlg, parseAlg, simplify, turnCount } from '../cube/alg.ts'
import { crossSolved, f2lSolved, openSlots, ollSignature, pllSignature, solvedUpToTopTurn, topOriented } from '../cube/cases.ts'
import { applyMoves, faceAt, isSolved, NORMALS, sameState, slotAt, stateBefore, upright, type Move, type State } from '../cube/cube.ts'
import { CASE_BY_ID, SETS, type CubeCase } from '../data/index.ts'
import { algFor, type Part, type Problem, type Step } from './problem.ts'

/** One way it could have gone: the whole solution, with the steps from the changed one on worked out again. */
export interface Way { steps: Step[]; finish: Move[] }
export type Checked = { ok: true; ways: Way[] } | { ok: false; reason: string }

const TOP_TURNS: Move[][] = [[], ['U'], ['U2'], ["U'"]]
const TOP = slotAt(NORMALS.U, NORMALS.U)

let known: Map<string, string> | null = null
/** The OLL or PLL on the cube, however it's turned. */
function caseOn(state: State): string | undefined {
  known ??= new Map(SETS.filter((s) => s.id === 'oll' || s.id === 'pll').flatMap((s) => s.cases.map((c) => {
    const at = upright(stateBefore(invertAlg(parseAlg(c.alg))))
    return [`${s.id} ${s.id === 'oll' ? ollSignature(at) : pllSignature(at)}`, c.id] as const
  })))
  return known.get(topOriented(state) ? `pll ${pllSignature(state)}` : `oll ${ollSignature(state)}`)
}

/** Has this step done its job? */
function stepDone(c: CubeCase, state: State): boolean {
  const s = upright(state)
  switch (c.set) {
    case 'f2l': return f2lSolved(s)
    // With a stuck piece only that pair matters. Front right is a later job.
    case 'adv': return f2lSolved(s) || (c.group.startsWith('Stuck') && crossSolved(s) && openSlots(s).join() === 'FR')
    case 'oll': case 'coll': case 'wv': return f2lSolved(s) && topOriented(s)
    case 'pll': return solvedUpToTopTurn(s)
  }
}
const MISSED: Record<CubeCase['set'], string> = {
  f2l: "That doesn't finish the pair, or it breaks something else", adv: "That doesn't finish the pair, or it breaks something else",
  oll: "That doesn't make the top yellow", coll: "That doesn't make the top yellow", wv: "That doesn't make the top yellow", pll: "That doesn't solve the cube",
}

/** The rest of the last layer from here, with your own algorithms. */
function theRest(state: State, yours: (part: Part) => Part): Step[] | null {
  const steps: Step[] = []
  while (f2lSolved(upright(state)) && !solvedUpToTopTurn(upright(state))) {
    const caseId = caseOn(upright(state))
    if (!caseId || steps.length > 1) return null
    const part = yours({ caseId })
    const moves = algFor(part)
    const c = CASE_BY_ID.get(caseId)!
    const align = TOP_TURNS.find((t) => stepDone(c, applyMoves(state, [...t, ...moves])))
    if (!align) return null
    steps.push({ ...part, align, moves, start: state })
    state = applyMoves(state, [...align, ...moves])
  }
  return steps
}

/** If you landed where the plan did, give or take a turn of the top, the plan still holds. */
function planned(next: Step[], state: State): Step[] | null {
  const turn = next.length ? TOP_TURNS.find((t) => sameState(applyMoves(state, t), next[0].start)) : undefined
  return turn ? [{ ...next[0], align: simplify([...turn, ...next[0].align]), start: state }, ...next.slice(1)] : null
}

/**
 * Check what you did for step `i` on this very cube. You don't have to mention the
 * turn that lines it up. When it works from more than one side and that changes
 * what comes next, there's a way for each.
 */
export function didDifferently(p: Pick<Problem, 'steps'>, i: number, text: string, yours: (part: Part) => Part): Checked {
  let moves: Move[]
  try { moves = parseAlg(text) } catch (e) { return { ok: false, reason: (e as Error).message } }
  if (!turnCount(moves)) return { ok: false, reason: 'No turns yet' }
  const step = p.steps[i]
  const c = CASE_BY_ID.get(step.caseId)!
  const found = new Map<string, Way>()
  for (const align of TOP_TURNS) {
    let state = applyMoves(step.start, [...align, ...moves])
    if (!stepDone(c, state)) continue
    // Some algorithms stop with the cube tipped over. The next one starts with yellow up.
    const tip = ['', "x'", 'x', "z'", 'z', 'x2'].find((r) => faceAt(r ? applyMoves(state, [r]) : state, TOP) === 'U')
    const all = tip ? [...moves, tip] : moves
    state = applyMoves(step.start, [...align, ...all])
    // A problem with one case ends there, whatever is left on the cube.
    const rest = p.steps.length > 1 ? planned(p.steps.slice(i + 1), state) ?? theRest(state, yours) : []
    if (!rest) continue
    const end = rest.length ? applyMoves(rest.at(-1)!.start, [...rest.at(-1)!.align, ...rest.at(-1)!.moves]) : state
    const key = rest.map((s) => s.caseId).join()
    if (!found.has(key)) found.set(key, {
      steps: [...p.steps.slice(0, i), { ...step, alg: all.join(' '), align, moves: all }, ...rest],
      finish: TOP_TURNS.find((t) => isSolved(applyMoves(end, t))) ?? [],
    })
  }
  return found.size ? { ok: true, ways: [...found.values()] } : { ok: false, reason: MISSED[c.set] }
}
