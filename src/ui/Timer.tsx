import { useCallback, useEffect, useRef, useState } from 'react'
import { applyMoves, SOLVED, type Move } from '../cube/cube.ts'
import { averageOf, type Solve } from '../course/progress.ts'
import { getScramble } from '../problems/client.ts'
import { add, askPassword, set, useSetting, useStore } from '../store/store.ts'
import type { Cube3D } from '../view/Cube3D.ts'
import { Choice, Digits, Fact, Moves, seconds, TOUCH, useKeys } from './bits.tsx'
import { CubeView } from './CubeView.tsx'
import { Running } from './Practice.tsx'

const HOLD = 300
const PARTS = ['Cross', 'F2L', 'OLL', 'PLL']
const shownTime = (s: Solve) => (s.penalty === 'dnf' ? 'DNF' : seconds(s.ms + (s.penalty === 2 ? 2000 : 0)) + (s.penalty === 2 ? '+' : ''))

export function Timer() {
  const { progress: p, canSave } = useStore()
  const splitting = useSetting('splits', false)
  const [scramble, setScramble] = useState<Move[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [phase, setPhase] = useState<'idle' | 'holding' | 'armed' | 'running'>('idle')
  const [marks, setMarks] = useState<number[]>([])
  const cube = useRef<Cube3D | null>(null)
  const [cubeReady, setCubeReady] = useState(false)
  const from = useRef(0)
  const hold = useRef(0)
  const next = useCallback(() => { setScramble(null); setFailed(false); getScramble().then(setScramble, () => setFailed(true)) }, [])
  useEffect(next, [next])
  useEffect(() => { cube.current?.setState(scramble ? applyMoves(SOLVED, scramble) : SOLVED) }, [scramble, cubeReady])

  const press = () => {
    if (phase === 'running') {
      const t = Math.round(performance.now() - from.current)
      if (splitting && marks.length < 3) { setMarks([...marks, t]); return }
      add({ type: 'solve', ms: t, scramble: (scramble ?? []).join(' '), ...(splitting ? { splits: marks } : {}) })
      setPhase('idle')
      next()
    } else if (phase === 'idle' && scramble) {
      setPhase('holding')
      hold.current = window.setTimeout(() => setPhase('armed'), HOLD)
    }
  }
  const release = () => {
    clearTimeout(hold.current)
    if (phase === 'armed') { from.current = performance.now(); setMarks([]); setPhase('running') }
    else if (phase === 'holding') setPhase('idle')
  }
  useKeys((e, up) => { if (e.key === ' ') { e.preventDefault(); if (up) release(); else press() } })

  const last = p.solves.at(-1)
  const idle = phase === 'idle'
  const hide = (show: boolean) => (show ? 'dim' : 'dim off')
  const best = p.solves.reduce((b, s) => (s.penalty === 'dnf' ? b : Math.min(b, s.ms + (s.penalty === 2 ? 2000 : 0))), Infinity)
  const withSplits = p.solves.filter((s) => s.splits?.length === 3 && s.penalty !== 'dnf').slice(-12)
  const parts = withSplits.length ? PARTS.map((_, i) => withSplits.reduce((sum, s) => { const m = [0, ...s.splits!, s.ms]; return sum + m[i + 1] - m[i] }, 0) / withSplits.length) : null
  const redo = (s: Solve, penalty?: 2 | 'dnf') => add({ type: 'remove', target: s.id }, { type: 'solve', ms: s.ms, scramble: s.scramble, ...(s.splits ? { splits: s.splits } : {}), ...(penalty ? { penalty } : {}) })

  return (
    <div className={`timer ${phase}`}>
      <section className="cell scramble">
        {scramble ? <Moves moves={scramble} /> : failed ? <p>The scramble didn't load. <button className="link" onClick={next}>Try again</button></p> : <p className="dim">Making a scramble</p>}
        <p className="dim">Yellow up, green front.</p>
      </section>
      <section className="cell face" onPointerDown={(e) => { if (!(e.target as HTMLElement).closest('button,a')) press() }} onPointerUp={release} onPointerCancel={release}>
        <div className="float">
        <p className="huge">{phase === 'running' ? <Running from={from.current} /> : phase === 'idle' && last ? <Digits>{shownTime(last)}</Digits> : <Digits>0.00</Digits>}</p>
        <div className="under">
          {phase === 'running' && splitting && <p className="big-label">{PARTS[marks.length]}</p>}
          <p className={hide(phase !== 'running')}>{phase === 'armed' ? 'Let go to start' : TOUCH ? 'Hold here, let go to start' : 'Hold space, let go to start'}{splitting && phase === 'idle' ? '. Tap again after cross, F2L and OLL.' : ''}</p>
          {last && !canSave && <p className={hide(idle)}>Not saved. <button className="link" onClick={() => void askPassword()}>Log in to keep your times</button></p>}
          <p className={`row tight ${idle && last ? '' : 'off'}`}>
            <button className="link" onClick={() => last && redo(last, last.penalty === 2 ? undefined : 2)}>{last?.penalty === 2 ? 'Remove +2' : '+2'}</button>
            <button className="link" onClick={() => last && redo(last, last.penalty === 'dnf' ? undefined : 'dnf')}>{last?.penalty === 'dnf' ? 'Remove DNF' : 'DNF'}</button>
            <button className="link" onClick={() => last && add({ type: 'remove', target: last.id })}>Delete</button>
          </p>
        </div>
        </div>
      </section>
      <aside className="side">
        <section className="cell small-cube"><CubeView label="3D cube showing the scramble" onReady={(c) => { cube.current = c; setCubeReady(!!c) }} /></section>
        <dl className="cell facts">
          <Fact name="Average of 5">{seconds(averageOf(p.solves, 5))}</Fact>
          <Fact name="Average of 12">{seconds(averageOf(p.solves, 12))}</Fact>
          <Fact name="Average of 50">{seconds(averageOf(p.solves, 50))}</Fact>
          <Fact name="Best">{Number.isFinite(best) ? seconds(best) : '–'}</Fact>
        </dl>
        <section className="cell">
          <div className="row"><h2>Where the time goes</h2></div>
          {parts && <Split parts={parts} />}
          <Choice label="Record splits" value={splitting ? 'on' : 'off'} options={[['off', 'Total only'], ['on', 'Splits']]} onChange={(v) => set('splits', v === 'on')} />
        </section>
        {p.solves.length > 0 && (
          <ol className="cell solves" aria-label="Recent solves">
            {p.solves.slice(-12).reverse().map((s, i) => <li key={s.id}><span className="dim">{p.solves.length - i}</span><span>{shownTime(s)}</span></li>)}
          </ol>
        )}
      </aside>
    </div>
  )
}

function Split({ parts }: { parts: number[] }) {
  const total = parts.reduce((a, b) => a + b)
  return (
    <ol className="split">
      {parts.map((ms, i) => <li key={i}><span>{PARTS[i]}</span><i style={{ width: `${(ms / total) * 100}%` }} /><span className="r">{seconds(ms, 1)}</span><span className="r dim">{Math.round((ms / total) * 100)}%</span></li>)}
    </ol>
  )
}
