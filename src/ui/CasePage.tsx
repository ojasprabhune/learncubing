import { useEffect, useMemo, useRef, useState } from 'react'
import { invertMove, parseAlg } from '../cube/alg.ts'
import { F2L_SLOTS, type F2LSlot } from '../cube/cases.ts'
import { applyMoves, isSolved, SOLVED } from '../cube/cube.ts'
import { checkAlg } from '../cube/verify.ts'
import { pllCue } from '../course/cue.ts'
import { algKey, inReview, recent } from '../course/progress.ts'
import { CASE_BY_ID } from '../data/index.ts'
import { getRun } from '../store/runs.ts'
import { add, resetCase, useProgress, useSetting } from '../store/store.ts'
import type { Cube3D } from '../view/Cube3D.ts'
import { caseState, stickersFor } from '../view/mask.ts'
import { Alg, Choice, Fact, seconds, Title, useKeys } from './bits.tsx'
import { CaseImage } from './CaseImage.tsx'
import { CubeView } from './CubeView.tsx'

const SLOT_NAMES: Record<F2LSlot, string> = { FR: 'Front right', FL: 'Front left', BL: 'Back left', BR: 'Back right' }

/** How many times in a row brings a solved cube back to solved. A quick way to drill with no setup. */
function repeats(alg: string): number {
  const moves = parseAlg(alg)
  let s = SOLVED
  for (let n = 1; n <= 12; n++) if (isSolved((s = applyMoves(s, moves)))) return n
  return 0
}

export function CasePage({ id, lesson }: { id: string; lesson?: boolean }) {
  const c = CASE_BY_ID.get(id)
  const p = useProgress()
  const pause = useSetting('pause', 0.4)
  const [slot, setSlot] = useState<F2LSlot>('FR')
  const [at, setAt] = useState(0)
  const [playing, setPlaying] = useState(false)
  const cube = useRef<Cube3D | null>(null)
  const [cubeReady, setCubeReady] = useState(false)
  const standard = c ? (slot === 'FR' ? c.alg : c.slots![slot]) : ''
  const alg = (c && p.algs.get(algKey(c.id, slot))) ?? standard
  const moves = useMemo(() => parseAlg(alg), [alg])
  const run = useRef(0)
  // Where the cube really is, known the moment a turn starts or lands. The page catches up a
  // little later, and pausing and playing in between must not make a turn twice.
  const turning = useRef(false)
  const place = useRef(0)
  // Where the turn in progress will land.
  const next = useRef(0)

  /** Show the cube just before move `n`, and stop there. */
  const jump = (n: number) => {
    if (!c || !cube.current) return
    run.current++
    turning.current = false
    place.current = next.current = n
    const state = caseState(c, slot, alg)
    cube.current.setState(applyMoves(state, moves.slice(0, n)), stickersFor(c, state))
    setAt(n)
    setPlaying(false)
  }
  const reset = () => jump(0)
  /** Turn one move on or back. */
  const turnTo = async (n: number) => {
    const mine = run.current
    const from = place.current
    turning.current = true
    next.current = n
    await cube.current?.turn(n > from ? moves[from] : invertMove(moves[n]), 260)
    if (mine !== run.current) return
    turning.current = false
    place.current = n
    setAt(n)
  }
  const step = (by: 1 | -1) => {
    const n = next.current + by
    setPlaying(false)
    if (n < 0 || n > moves.length) return
    // Pressed faster than the cube turns: skip ahead rather than drop the press.
    if (turning.current) jump(n)
    else void turnTo(n)
  }
  useEffect(reset, [c, slot, alg, cubeReady])

  useEffect(() => {
    if (!playing || !cube.current) return
    if (at >= moves.length) { setPlaying(false); return }
    const mine = run.current
    const t = setTimeout(async () => {
      if (mine !== run.current || turning.current || place.current !== at) return
      void turnTo(at + 1)
    }, pause * 1000)
    return () => clearTimeout(t)
  }, [playing, at, moves, pause])

  const toggle = () => { if (place.current >= moves.length) { reset(); setPlaying(true) } else setPlaying((on) => !on) }
  useKeys((e, up) => {
    if (e.key === ' ') { e.preventDefault(); if (!up) toggle(); return }
    if (up) return
    if (e.key === 'r') reset()
    if (e.key === 'ArrowRight') step(1)
    if (e.key === 'ArrowLeft') step(-1)
  })

  if (!c) return <p className="cell">No such case. <a href="#/cases">See all cases</a></p>
  const k = p.cases.get(c.id)
  const loops = repeats(alg)
  const left = getRun(`lesson/${c.id}/0`)
  const note = c.set === 'pll' ? pllCue(c, alg) : c.note
  const mine = p.algs.has(algKey(c.id, slot))
  const options = [standard, ...(slot === 'FR' ? c.alts : [])]

  return (
    <div className="practice case">
      <Title>{c.name}</Title>
      <section className="cell count"><strong>{c.group}</strong>{lesson && <span className="dim">New case</span>}{c.set === 'pll' && <span className="swaps"><CaseImage c={c} alg={alg} /></span>}</section>
      <section className="cell stage">
        {note && <p className="note">{note}</p>}
        <CubeView label={`3D cube showing ${c.name}`} onReady={(x) => { cube.current = x; setCubeReady(!!x) }} />
        <button className="link corner" onClick={(e) => { e.currentTarget.blur(); toggle() }}>{playing ? 'Pause' : at >= moves.length ? 'Play again' : 'Play'} <kbd>space</kbd></button>
      </section>
      <aside className="side">
        <section className="cell">
          <div className="row"><h2>Algorithm</h2>{at > 0 && <button className="link" onClick={(e) => { reset(); e.currentTarget.blur() }}>Reset <kbd>r</kbd></button>}</div>
          <Alg text={alg} at={at || playing ? at : undefined} big onPick={jump} />
          {c.slots && <Choice label="Slot" value={slot} options={F2L_SLOTS.map((s) => [s, SLOT_NAMES[s]] as const)} onChange={setSlot} />}
        </section>
        <section className="cell act">
          <a className="solid" href={`#/practice/${c.id}`}>{left ? `Continue, ${left.rows.length} of ${left.items.length} done` : lesson ? 'Start 12 problems' : 'Practice'}</a>
          {loops > 1 && slot === 'FR' && <p className="dim">To drill without a setup, start solved and do it {loops === 2 ? 'twice' : `${loops} times`}. The cube ends solved.</p>}
        </section>
        {k && (
          <dl className="cell facts">
            <Fact name="Tries">{k.attempts}</Fact>
            <Fact name="Misses">{k.misses}</Fact>
            <Fact name="Usual time">{seconds(recent(k.times), 1)}</Fact>
            <Fact name="Best">{k.times.length ? seconds(Math.min(...k.times), 1) : '–'}</Fact>
          </dl>
        )}
        <section className="cell swap">
          <h2>Use a different algorithm</h2>
          <ul>
            {options.map((a) => (
              <li key={a}><button aria-pressed={a === alg} onClick={() => add({ type: 'alg', caseId: c.id, ...(slot === 'FR' ? {} : { slot }), alg: a === standard ? null : a })}><Alg text={a} /></button></li>
            ))}
            {mine && !options.includes(alg) && <li><button aria-pressed><Alg text={alg} /></button></li>}
          </ul>
          <OwnAlg key={slot} onSave={(text) => add({ type: 'alg', caseId: c.id, ...(slot === 'FR' ? {} : { slot }), alg: text })} check={(t) => checkAlg(c, t, slot)} />
        </section>
        <section className="cell">
          <button className="link" onClick={() => add({ type: 'known', caseId: c.id, known: !inReview(k) })} disabled={k?.learned}>{k?.learned ? 'In your reviews' : k?.known ? 'Remove from my reviews' : 'I already know this one'}</button>
          {k && (k.attempts > 0 || k.learned || k.spotted.length > 0 || k.unspotted) && <Reset key={c.id} name={c.name} onReset={() => resetCase(c.id)} />}
        </section>
      </aside>
    </div>
  )
}

/** Two clicks, because it takes back everything you've done on the case. */
function Reset({ name, onReset }: { name: string; onReset: () => void }) {
  const [sure, setSure] = useState(false)
  if (!sure) return <button className="link" onClick={() => setSure(true)}>Reset this case</button>
  return (
    <>
      <p>{`This erases your tries and times for ${name} and makes it new again.`}</p>
      <div className="choice"><button onClick={onReset}>Erase</button><button onClick={() => setSure(false)}>Cancel</button></div>
    </>
  )
}

function OwnAlg({ check, onSave }: { check: (t: string) => ReturnType<typeof checkAlg>; onSave: (t: string) => void }) {
  const [text, setText] = useState('')
  const verdict = text.trim() ? check(text) : null
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (verdict?.ok) { onSave(verdict.moves.join(' ')); setText('') } }}>
      <label htmlFor="own">Paste your own</label>
      <div className="join"><input id="own" value={text} onChange={(e) => setText(e.target.value)} placeholder="R U R' U'" spellCheck={false} autoComplete="off" autoCapitalize="off" /><button disabled={!verdict?.ok}>Use it</button></div>
      {verdict && <p className={verdict.ok ? 'good' : 'bad'} role="status">{verdict.ok ? 'Checked. It solves this case.' : `${verdict.reason}.`}</p>}
    </form>
  )
}
