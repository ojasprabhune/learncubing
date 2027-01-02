import { useMemo, useState } from 'react'
import { withYourAlg } from '../course/session.ts'
import { CASE_BY_ID } from '../data/index.ts'
import { didDifferently, type Way } from '../problems/differently.ts'
import { stepMoves, type Problem } from '../problems/problem.ts'
import { useProgress } from '../store/store.ts'
import { Alg } from './bits.tsx'

/** Say how you really solved one step. The cube works out the rest. */
export function Differently({ problem, index, onUse, onClose }: { problem: Problem; index: number; onUse: (w: Way) => void; onClose: () => void }) {
  const progress = useProgress()
  const step = problem.steps[index]
  const c = CASE_BY_ID.get(step.caseId)!
  const shown = stepMoves(step).flat().join(' ')
  const [text, setText] = useState(shown)
  const result = useMemo(() => (text.trim() ? didDifferently(problem, index, text, (part) => withYourAlg(progress, part)) : null), [text, problem, index, progress])
  const others = !step.slot || step.slot === 'FR' ? [c.alg, ...(c.alts ?? [])].filter((a) => a !== step.moves.join(' ')) : []
  const ways = result?.ok ? result.ways : []
  const same = text === shown && ways.length < 2
  const nextName = (w: Way) => w.steps.slice(index + 1).map((s) => CASE_BY_ID.get(s.caseId)!.name).join(', then ') || 'Nothing, it was solved'
  return (
    <form className="swap differently" onSubmit={(e) => { e.preventDefault(); if (ways.length === 1 && !same) onUse(ways[0]) }}>
      <label htmlFor="did">What you did</label>
      <div className="join">
        <input id="did" value={text} onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()} spellCheck={false} autoComplete="off" autoCapitalize="off" />
        {ways.length < 2 && <button disabled={!ways.length || same}>Use it</button>}
      </div>
      {others.length > 0 && <ul>{others.map((a) => <li key={a}><button type="button" aria-pressed={a === text} onClick={() => setText(a)}><Alg text={a} /></button></li>)}</ul>}
      {result && !result.ok && <p className="bad" role="status">{result.reason}.</p>}
      {ways.length === 1 && !same && <p className="good" role="status">{problem.steps.length > 1 && index + 1 < problem.steps.length ? `That works. Next was ${nextName(ways[0])}.` : 'That works.'}</p>}
      {ways.length > 1 && <>
        <p role="status">This works from more than one side. What came next?</p>
        <ul>{ways.map((w) => <li key={nextName(w)}><button type="button" onClick={() => onUse(w)}>{nextName(w)}</button></li>)}</ul>
      </>}
      <button type="button" className="link" onClick={onClose}>Cancel</button>
    </form>
  )
}
