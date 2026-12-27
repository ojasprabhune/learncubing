// The checks an algorithm must pass before the app will show it, including ones you paste in.
import type { CubeCase, SetId } from '../data/types.ts'
import { invertAlg, parseAlg, turnCount } from './alg.ts'
import { collSignature, crossSolved, f2lSignature, ollSignature, openSlots, pllSignature, wvSignature, type F2LSlot } from './cases.ts'
import { stateBefore, type Move, type State } from './cube.ts'

/** Which pair is stuck in an advanced case, and where its pieces are, however the rest looks. */
export function stuckSignature(state: State): string | null {
  if (!crossSolved(state)) return null
  const open = openSlots(state)
  if (open.length !== 2 || !open.includes('FR')) return null
  const target = open.find((s) => s !== 'FR')!
  const sig = f2lSignature(state, target, ['FR'])
  return sig && `${target} ${sig}`
}

/** Both open pairs matter in keyhole and pseudo-slot cases. */
function openPairsSignature(state: State): string | null {
  if (!crossSolved(state)) return null
  const open = openSlots(state)
  const one = open.map((s) => f2lSignature(state, s, open.filter((o) => o !== s)))
  return one.includes(null) ? null : open.join('+') + one.join('/')
}

export function signatureOf(set: SetId, group: string, state: State, slot: F2LSlot = 'FR'): string | null {
  switch (set) {
    case 'pll': return pllSignature(state)
    case 'oll': return ollSignature(state)
    case 'coll': return collSignature(state)
    case 'wv': return wvSignature(state)
    case 'f2l': return f2lSignature(state, slot)
    case 'adv': return group.startsWith('Stuck') ? stuckSignature(state) : openPairsSignature(state)
  }
}

export type Verdict = { ok: true; moves: Move[] } | { ok: false; reason: string }

/** Does this text solve this case? Says why not in plain words. */
export function checkAlg(c: CubeCase, text: string, slot: F2LSlot = 'FR'): Verdict {
  let moves: Move[]
  try {
    moves = parseAlg(text)
  } catch (e) {
    return { ok: false, reason: (e as Error).message }
  }
  if (!turnCount(moves)) return { ok: false, reason: 'No turns yet' }
  const reference = c.set === 'f2l' && slot !== 'FR' ? c.slots![slot] : c.alg
  const want = signatureOf(c.set, c.group, stateBefore(invertAlg(parseAlg(reference))), slot)
  const got = signatureOf(c.set, c.group, stateBefore(invertAlg(moves)), slot)
  if (got === want) return { ok: true, moves }
  return { ok: false, reason: got ? `This solves a different case, not ${c.name}` : 'This disturbs pieces that should stay solved' }
}
