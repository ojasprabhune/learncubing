import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { seenCue } from '../course/cue.ts'
import { algKey, dueCases } from '../course/progress.ts'
import { recognitionRound, type Flash } from '../course/session.ts'
import { SOLVED } from '../cube/cube.ts'
import { CASE_BY_ID } from '../data/index.ts'
import { dropRuns, getRun, saveRun, type Row } from '../store/runs.ts'
import { add, getSnapshot, sendNow, undo, useProgress } from '../store/store.ts'
import type { Cube3D } from '../view/Cube3D.ts'
import { flashState, stickersFor } from '../view/mask.ts'
import { Alg, Digits, seconds, Title, useKeys } from './bits.tsx'
import { CaseImage } from './CaseImage.tsx'
import { CubeView } from './CubeView.tsx'
import { Back, Running, Summary } from './Practice.tsx'

const WORDS = { got: 'Knew it', slow: 'Slow', forgot: 'Missed' }

/** A case appears, the clock is already running, and you stop it once you know the algorithm. */
export function Recognize() {
  const fresh = () => recognitionRound(getSnapshot().progress, String(Date.now()))
  const kept = useMemo(() => getRun<Flash>('recognize'), [])
  const [round, setRound] = useState(() => (kept?.items.every((f) => CASE_BY_ID.has(f.caseId)) ? kept.items : fresh()))
  const p = useProgress()
  const [n, setN] = useState(-1)
  const [phase, setPhase] = useState<'ready' | 'looking' | 'answer' | 'done'>('ready')
  const [ms, setMs] = useState(0)
  const [rows, setRows] = useState<Row[]>(() => (round === kept?.items ? kept.rows : []))
  const saved = useRef(round === kept?.items ? kept.saved : [])
  const cube = useRef<Cube3D | null>(null)
  const from = useRef(0)
  const flash: Flash | undefined = round[n]
  const c = flash && CASE_BY_ID.get(flash.caseId)!
  const alg = c && (p.algs.get(algKey(c.id)) ?? c.alg)

  const show = useCallback((i: number, list = round) => {
    const f = list[i]
    const it = CASE_BY_ID.get(f.caseId)!
    const state = flashState(it, f)
    cube.current?.lookFrom('front')
    cube.current?.setState(state, stickersFor(it, state))
    from.current = performance.now()
    setN(i)
    setPhase('looking')
  }, [round])
  const stop = () => { setMs(performance.now() - from.current); setPhase('answer') }
  const answer = (known: boolean) => {
    const ids = add({ type: 'recognize', caseId: c!.id, ms: Math.round(ms), known })
    const next: Row[] = [...rows, { names: c!.name, ms, rating: known ? 'got' : 'forgot' }]
    setRows(next)
    saved.current = [...saved.current, ids]
    if (n + 1 < round.length) { saveRun('recognize', { items: round, rows: next, saved: saved.current }); show(n + 1) }
    else { dropRuns('recognize'); setPhase('done'); sendNow() }
  }
  /** Stopped by accident: this one comes back at the end of the round, once you've forgotten the answer. */
  const later = () => {
    const moved = [...round.slice(0, n), ...round.slice(n + 1), round[n]]
    setRound(moved)
    if (rows.length) saveRun('recognize', { items: moved, rows, saved: saved.current })
    show(n, moved)
  }
  /** Take back the last answer, and go back to give it again. */
  const undoLast = () => {
    const last = rows.at(-1)
    if (!last) return
    undo(saved.current.at(-1)!)
    saved.current = saved.current.slice(0, -1)
    const left = rows.slice(0, -1)
    setRows(left)
    saveRun('recognize', { items: round, rows: left, saved: saved.current })
    show(left.length)
    setMs(last.ms)
    setPhase('answer')
  }
  const startOver = () => {
    dropRuns('recognize')
    saved.current = []
    setRound(fresh()); setRows([]); setN(-1); setPhase('ready')
    cube.current?.setState(SOLVED)
  }
  const press = () => { if (phase === 'ready') show(rows.length); else if (phase === 'looking') stop() }
  useKeys((e, up) => {
    if (e.key === ' ') { e.preventDefault(); if (!up) press() }
    else if (!up && phase === 'answer' && (e.key === '1' || e.key === '2')) answer(e.key === '1')
    else if (!up && phase === 'answer' && e.key === 'r') later()
    else if (!up && phase !== 'answer' && phase !== 'done' && e.key === 'u') undoLast()
  })
  useEffect(() => () => sendNow(), [])

  if (phase === 'done') return <Summary title="Recognize" rows={rows} words={WORDS} label={rows.some((r) => r.rating === 'forgot') ? 'The ones you missed are up for review.' : 'Nothing missed.'} after={dueCases(p, Date.now()).length ? [['Review', 'review'], ['Today', 'today']] : [['Today', 'today']]} />

  return (
    <div className="practice">
      <Title>{phase === 'answer' ? c!.name : 'Recognize'}</Title>
      <section className="cell count"><strong><Digits>{String(phase === 'ready' ? rows.length + 1 : n + 1)}</Digits> / {round.length}</strong><span className="dim">No setup needed</span><Back off={!rows.length || phase === 'answer'} onUndo={undoLast} onStartOver={startOver} /></section>
      <section className="cell stage" onPointerDown={(e) => { if (phase === 'looking' && !(e.target as HTMLElement).closest('button')) stop() }}>
        <CubeView label="3D cube showing a case" onReady={(x) => { cube.current = x }} />
        {phase === 'ready' && <p className="note">Put your cube down. Cases appear from any side, as they do in a solve.</p>}
      </section>
      <aside className="side">
        <section className="cell act">
          {phase === 'ready' && <button className="solid" onClick={press}>Start <kbd>space</kbd></button>}
          {phase === 'looking' && <><button className="clock" onPointerDown={stop}><Running from={from.current} /></button><p className="dim">Stop as soon as you know the algorithm.</p></>}
          {phase === 'answer' && <>
            <div className="row"><p className="clock"><Digits>{seconds(ms)}</Digits></p><button className="link" onClick={(e) => { later(); e.currentTarget.blur() }}>Ask again later <kbd>r</kbd></button></div>
            <div className="choice rate" role="group" aria-label={`Did you know ${c!.name}?`}>
              <button onClick={() => answer(true)}><kbd>1</kbd>Knew it</button>
              <button onClick={() => answer(false)}><kbd>2</kbd>Missed</button>
            </div>
          </>}
        </section>
        {phase === 'answer' && (
          <section className="cell answer">
            {c!.set === 'pll' && <div><h2>How to spot it</h2><p>{seenCue(c!.id, flashState(c!, flash!))}</p></div>}
            <div><h2>Algorithm</h2><Alg text={alg!} /></div>
            <div className="shown"><CaseImage c={c!} alg={alg} /><p className="dim">Hold it this way to start the algorithm.</p></div>
          </section>
        )}
      </aside>
    </div>
  )
}
