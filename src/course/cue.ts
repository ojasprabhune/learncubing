import { applyMoves, faceAt, SLOTS, SOLVED, type Face, type State } from '../cube/cube.ts'
import { ALL_CASES, type CubeCase } from '../data/index.ts'
import { caseState, flashState } from '../view/mask.ts'

type Side = 'F' | 'R' | 'B' | 'L'
const SIDES: readonly Side[] = ['F', 'R', 'B', 'L']
const WHERE: Record<Side, string> = { F: 'in front', R: 'on the right', B: 'in back', L: 'on the left' }
const TOWARD: Record<Side, string> = { F: 'front', R: 'right', B: 'back', L: 'left' }
/** Which way is left and right when you look at each side. */
const ENDS: Record<Side, readonly [Side, Side]> = { F: ['L', 'R'], R: ['F', 'B'], B: ['R', 'L'], L: ['B', 'F'] }

/** The three top-layer stickers of a side, left to right as you look at it. */
export const rowOf = (state: State, side: Side): Face[] => SLOTS.flatMap((s, i) => (s.face === side && s.pos[1] === 1 ? [faceAt(state, i)] : []))

const list = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`)

/**
 * What to look for on the sides of a PLL, held the way its algorithm starts.
 * Worked out from the cube itself, so it's true for your own algorithm as well.
 */
export function pllCue(c: CubeCase, alg?: string): string {
  const state = caseState(c, 'FR', alg)
  const bars: Side[] = [], lights: Side[] = []
  const blocks: { side: Side; toward: Side }[] = []
  for (const side of SIDES) {
    const [a, b, d] = rowOf(state, side)
    if (a === b && b === d) bars.push(side)
    else if (a === d) lights.push(side)
    else if (a === b) blocks.push({ side, toward: ENDS[side][0] })
    else if (b === d) blocks.push({ side, toward: ENDS[side][1] })
  }
  if (lights.length === 4) {
    const [a, b] = rowOf(state, 'F')
    const across = ({ F: 'B', B: 'F', L: 'R', R: 'L' } as Record<string, string>)[a] === b
    return `Headlights on every side, with ${across ? 'the opposite color' : 'a neighboring color'} between them.`
  }
  const parts: string[] = []
  if (bars.length) parts.push(`solved bar ${WHERE[bars[0]]}`)
  if (lights.length === 3) {
    // Ua and Ub look alike except for where this piece belongs. Go by the headlights, not
    // the centers, since the top may still need a turn at the end.
    const across = lights.find((s) => !ENDS[s].includes(bars[0]))!
    const middle = rowOf(state, across)[1]
    const home = lights.find((s) => rowOf(state, s)[0] === middle)!
    parts.push(`headlights elsewhere. The middle piece ${WHERE[across]} belongs ${WHERE[home]}`)
  } else if (lights.length) parts.push(`headlights ${list(lights.map((s) => WHERE[s]))}`)
  const right = blocks.every((b) => b.toward === ENDS[b.side][1])
  if (blocks.length >= 3) parts.push(`blocks of two on ${blocks.length === 4 ? 'every side' : 'the other sides'}, each at the ${right ? 'right' : 'left'} end`)
  else if (blocks.length === 2) {
    const [x, y] = blocks
    if (x.toward === y.side && y.toward === x.side) parts.push(`two blocks meeting at the ${[x, y].map((b) => TOWARD[b.side]).sort((a) => (a === 'front' || a === 'back' ? -1 : 1)).join(' ')} corner`)
    else if (x.toward === y.toward) parts.push(`blocks of two ${list([x, y].map((b) => WHERE[b.side]))}, both toward the ${TOWARD[x.toward]}`)
    else parts.push(`blocks of two ${list(blocks.map((b) => `${WHERE[b.side]} toward the ${TOWARD[b.toward]}`))}`)
  } else if (blocks.length) parts.push(`block of two ${WHERE[blocks[0].side]}, toward the ${TOWARD[blocks[0].toward]}`)
  if (!parts.length) return 'No headlights and no blocks on any side.'
  if (!lights.length && !blocks.length) parts.push('nothing else matches')
  return parts.map((s) => s[0].toUpperCase() + s.slice(1)).join('. ') + '.'
}

// Telling a PLL from the two sides you can see

/** The six top-layer stickers in view, left to right: the front side, then the right side. */
const inView = (state: State): Face[] => [...rowOf(state, 'F'), ...rowOf(state, 'R')]
const ACROSS: Record<Face, Face> = { U: 'D', D: 'U', F: 'B', B: 'F', L: 'R', R: 'L' }
type Relation = 'match' | 'opposite' | 'neighboring'
const relation = (a: Face, b: Face): Relation => (a === b ? 'match' : ACROSS[a] === b ? 'opposite' : 'neighboring')

/** `near` is the end by the corner that faces you. */
function sideLook([a, b, c]: Face[], near: 'left' | 'right'): string {
  if (a === b && b === c) return 'a solved bar'
  if (a === c) return `headlights with ${relation(a, b) === 'opposite' ? 'the opposite color' : 'a neighboring color'} between them`
  if (a !== b && b !== c) return 'no blocks'
  return `a block of two at the ${(a === b) === (near === 'left') ? 'near' : 'far'} end`
}
const sidesLook = (x: Face[]) => `Left: ${sideLook(x.slice(0, 3), 'right')}. Right: ${sideLook(x.slice(3), 'left')}.`

const PLACE = ['far end', 'middle', 'near end', 'near end', 'middle', 'far end']
function compare(i: number, j: number, x: Face[]): string {
  const how = relation(x[i], x[j])
  const sides = [i, j].map((k) => (k < 3 ? 'left' : 'right'))
  const what = sides[0] === sides[1]
    ? PLACE[i] !== 'middle' && PLACE[j] !== 'middle' ? `The two ends of the ${sides[0]} side` : `The ${PLACE[i]} and ${PLACE[j]} of the ${sides[0]} side`
    : PLACE[i] === PLACE[j] ? `The two ${PLACE[i]}s` : `The ${PLACE[i]} of the left side and the ${PLACE[j]} of the right side`
  return how === 'match' ? `${what} match.` : `${what} are ${how} colors.`
}
interface Clue { rank: number; say: (x: Face[]) => string }
const PAIRS = [0, 1, 2, 3, 4, 5].flatMap((i) => [0, 1, 2, 3, 4, 5].filter((j) => j > i).map((j) => [i, j] as const))
/** Things to check when the pattern alone fits several cases, easiest to see first. */
function cluesFor(x: Face[]): Clue[] {
  const ease = { match: 1, opposite: 2, neighboring: 3 }
  return [
    { rank: 0, say: (y: Face[]) => `${['', 'One color shows', 'Two colors show', 'Three colors show', 'All four colors show'][new Set(y).size]}.` },
    ...PAIRS.map(([i, j]) => ({ rank: ease[relation(x[i], x[j])], say: (y: Face[]) => compare(i, j, y) })),
  ].sort((a, b) => a.rank - b.rank)
}

let views: { id: string; x: Face[] }[] | null = null
const allViews = () => (views ??= ALL_CASES.filter((c) => c.set === 'pll').flatMap((c) => [0, 1, 2, 3].flatMap((top) => [0, 1, 2, 3].map((side) => ({ id: c.id, x: inView(flashState(c, { top, side })) })))))

/**
 * How to tell a PLL from the two sides in view. If other cases show the same
 * blocks and headlights, it adds the one or two clues that rule them all out.
 */
export function seenCue(id: string, state: State): string {
  const x = inView(state)
  const look = sidesLook(x)
  const others = allViews().filter((v) => v.id !== id && sidesLook(v.x) === look)
  if (!others.length) return look
  const clues = cluesFor(x)
  const settles = (...some: Clue[]) => others.every((v) => some.some((c) => c.say(v.x) !== c.say(x)))
  const one = clues.find((c) => settles(c))
  if (one) return `${look} ${one.say(x)}`
  const two = clues.flatMap((a, i) => clues.slice(i + 1).map((b) => [a, b])).filter((p) => settles(...p)).sort((p, q) => p[0].rank + p[1].rank - q[0].rank - q[1].rank)[0]
  return [look, ...two.map((c) => c.say(x))].join(' ')
}

export interface Swap { from: number; to: number; both: boolean }

/**
 * Where each top piece goes. Pieces that trade places share one arrow. Some
 * algorithms leave a turn of the top for the end, which would make every piece
 * look like it moves, so that turn is left out.
 */
export function swaps(state: State): Swap[] {
  const top = SLOTS.flatMap((s, i) => (s.face === 'U' ? [i] : []))
  let best = { moved: Infinity, longest: Infinity, to: new Map<number, number>() }
  for (const turn of [[], ['U'], ['U2'], ["U'"]]) {
    const turned = applyMoves(SOLVED, turn)
    const to = new Map(top.map((i) => [i, turned.indexOf(state[i])]))
    const moved = top.filter((i) => to.get(i) !== i).length
    const longest = Math.max(...top.map((i) => { let n = 1; for (let k = to.get(i)!; k !== i; k = to.get(k)!) n++; return n }))
    if (moved < best.moved || (moved === best.moved && longest < best.longest)) best = { moved, longest, to }
  }
  return top.flatMap((from) => {
    const to = best.to.get(from)!
    const both = best.to.get(to) === from
    return to === from || (both && from > to) ? [] : [{ from, to, both }]
  })
}
