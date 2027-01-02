import { useCallback, useEffect, useRef, useState } from 'react'
import { applyMove, SOLVED } from '../cube/cube.ts'
import { invertMove } from '../cube/alg.ts'
import { CASE_BY_ID } from '../data/index.ts'
import type { Mode } from '../course/session.ts'
import { algKey, inReview, recent } from '../course/progress.ts'
import { getProblem } from '../problems/client.ts'
import { checkAlg } from '../cube/verify.ts'
import type { Way } from '../problems/differently.ts'
import { stepMoves, type Problem, type ProblemSpec } from '../problems/problem.ts'
import type { EventBody, Rating } from '../store/events.ts'
import { dropRuns, saveRun, type Row, type Run } from '../store/runs.ts'
import { add, askPassword, set, undo, useProgress, useSetting, useStore } from '../store/store.ts'
import type { Cube3D } from '../view/Cube3D.ts'
import { Chunks, Choice, Digits, Moves, seconds, Title, useKeys } from './bits.tsx'
import { CubeView } from './CubeView.tsx'
import { Differently } from './Differently.tsx'

type SetupMode = 'auto' | 'letters'
type Phase = 'setup' | 'ready' | 'timing' | 'rate' | 'done'
const SETUP_MODES: readonly (readonly [SetupMode, string])[] = [['auto', 'Auto'], ['letters', 'Letters']]
const RATINGS: readonly (readonly [Rating, string])[] = [['got', 'Got it'], ['slow', 'Slow'], ['forgot', 'Forgot']]

const WORDS = Object.fromEntries(RATINGS) as Record<Rating, string>

export function Practice({ title, titleAt, name, run, mode, onDone, doneLabel, after }: {
  title: string
  /** The title for one problem, when naming the case would give it away. */
  titleAt?: (n: number) => string
  /** What this set is saved under, so you can leave and pick it up again. */
  name: string
  run: Run<ProblemSpec>
  mode: Mode
  onDone: (rows: Row[]) => void
  doneLabel: string
  /** Where to go next, as [label, route]. The first is the main one. */
  after: readonly (readonly [string, string])[]
}) {
  const progress = useProgress()
  const specs = run.items
  // Only known modes count: an old save may name one that's gone.
  const setupMode: SetupMode = useSetting<string>('setupMode', 'auto') === 'letters' ? 'letters' : 'auto'
  const pause = useSetting('pause', 0.4)
  const { settingsOpen } = useStore()
  const [n, setN] = useState(run.rows.length)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [failed, setFailed] = useState(false)
  const [phase, setPhase] = useState<Phase>('setup')
  const [at, setAt] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [ms, setMs] = useState(0)
  const [shown, setShown] = useState(false)
  const [ratings, setRatings] = useState<Rating[]>([])
  const [rows, setRows] = useState<Row[]>(run.rows)
  // The events each finished problem saved, for taking them back.
  const saved = useRef(run.saved)
  const [take, setTake] = useState(0)
  const cube = useRef<Cube3D | null>(null)
  const [cubeReady, setCubeReady] = useState(false)
  const startedAt = useRef(0)
  const turning = useRef(false)
  // Which run-through of the setup we're on, so a turn that lands after a restart is ignored.
  const latest = useRef(0)
  // How many turns the cube has really made. The page catches up a little later, and pausing and
  // playing in between must not make a turn twice.
  const place = useRef(0)
  // Where the turn in progress will land.
  const next = useRef(0)
  // Which showing of the solution is on. Starting another, or moving on, ends the one before.
  const watching = useRef(0)

  // When you solved a step your own way: the problem as planned, and which step you changed.
  const [changed, setChanged] = useState<{ planned: Problem; steps: number[] } | null>(null)
  const [telling, setTelling] = useState<number | null>(null)

  const specAt = useCallback((i: number): ProblemSpec | undefined => specs[i], [specs])
  const spec = specAt(n)

  useEffect(() => {
    if (!spec) return
    let live = true
    setProblem(null); setChanged(null); setTelling(null)
    setFailed(false)
    getProblem(spec).then((p) => live && setProblem(p), () => live && setFailed(true))
    // Stay two ahead so the next one is instant.
    for (const i of [n + 1, n + 2]) { const s = specAt(i); if (s) void getProblem(s).catch(() => {}) }
    return () => { live = false }
  }, [spec, n, specAt])

  const restart = useCallback(() => {
    // Paint right here, not in a later effect, or a fast key press gets painted over.
    turning.current = false
    latest.current++
    place.current = next.current = 0
    watching.current++
    cube.current?.setState(SOLVED)
    setPhase('setup'); setAt(0); setPlaying(true); setMs(0); setShown(false); setRatings([]); setTake((t) => t + 1)
  }, [])

  const turnMs = Math.round(Math.min(260, 120 + pause * 260))
  /** Turn one move on or back. Going back from the end of a setup returns to it. */
  const turnTo = useCallback(async (to: number) => {
    if (!problem) return
    const now = latest.current
    const from = place.current
    turning.current = true
    next.current = to
    await cube.current?.turn(to > from ? problem.setup[from] : invertMove(problem.setup[to]), turnMs)
    if (now !== latest.current) return
    turning.current = false
    place.current = to
    setAt(to)
    if (to < problem.setup.length) { setPhase('setup'); setShown(false) }
  }, [problem, turnMs])
  /** Show the cube just before move `to` of the setup, and stop there. */
  const jump = (to: number) => {
    if (!problem) return
    latest.current++
    watching.current++
    turning.current = false
    place.current = next.current = to
    cube.current?.setState(stateAfter(problem, to))
    setAt(to); setPlaying(false); setShown(false)
    setPhase(to < problem.setup.length ? 'setup' : 'ready')
  }
  const step = (by: 1 | -1) => {
    if (!problem) return
    const to = next.current + by
    setPlaying(false)
    if (to < 0 || to > problem.setup.length) return
    // Pressed faster than the cube turns, or while the solution plays: go straight there.
    if (turning.current || shown) jump(to)
    else void turnTo(to)
  }

  // Taking back a rating returns to a problem that's already solved, so there's no setup to show.
  useEffect(() => {
    if (phase === 'rate' && problem && cubeReady) cube.current?.setState(stateAfter(problem, problem.setup.length))
  }, [problem, cubeReady])

  // On auto, make the next turn after the pause. It waits while settings cover the cube.
  useEffect(() => {
    if (!problem || phase !== 'setup' || !cubeReady) return
    if (at >= problem.setup.length) { setPhase('ready'); return }
    if (setupMode !== 'auto' || !playing || settingsOpen) return
    // The first turn waits longer, so you can get your hands in place.
    const t = setTimeout(() => { if (!turning.current && place.current === at) void turnTo(at + 1) }, at === 0 ? 1400 : pause * 1000)
    return () => clearTimeout(t)
  }, [problem, phase, at, setupMode, playing, pause, turnTo, cubeReady, settingsOpen, take])

  const skipToCase = () => {
    if (!problem) return
    latest.current++
    turning.current = false
    cube.current?.setState(stateAfter(problem, problem.setup.length))
    place.current = next.current = problem.setup.length
    setAt(problem.setup.length)
    setPhase('ready')
  }
  const start = () => {
    // Watching the solution first leaves the cube solved, or partway there.
    watching.current++
    skipToCase()
    startedAt.current = performance.now()
    setPhase('timing')
  }
  const stop = () => { setMs(performance.now() - startedAt.current); setPhase('rate') }

  /** Throw this try away and time the same case again, with no new setup. */
  const redo = () => {
    if (!problem) return
    watching.current++
    setRatings([]); setMs(0); setShown(false); setTelling(null)
    if (changed) { setProblem(changed.planned); setChanged(null) }
    skipToCase()
  }
  /** Take back the last rating, and go back to give it again. */
  const undoLast = () => {
    const last = rows.at(-1)
    if (!last) return
    undo(saved.current.at(-1)!)
    saved.current = saved.current.slice(0, -1)
    const left = rows.slice(0, -1)
    setRows(left)
    saveRun(name, { items: specs, rows: left, saved: saved.current })
    restart(); setN(left.length); setProblem(null); setPhase('rate'); setMs(last.ms)
  }
  /** Back to the first problem. What you've already done still counts as practice. */
  const startOver = () => {
    dropRuns(name)
    saved.current = []
    setRows([]); restart(); setN(0); setProblem(null)
  }

  const useWay = (i: number, w: Way) => {
    if (!problem) return
    watching.current++
    setChanged({ planned: changed?.planned ?? problem, steps: [...(changed?.steps ?? []).filter((k) => k < i), i] })
    setProblem({ ...problem, ...w })
    setRatings([]); setTelling(null)
  }
  // A case you haven't learned can turn up when you go your own way. It's shown but not rated.
  const counts = (s: Problem['steps'][number]) => !changed || changed.planned.steps.some((x) => x.caseId === s.caseId) || inReview(progress.cases.get(s.caseId))
  const asked = problem?.steps.filter(counts) ?? []

  const finish = (all: Rating[]) => {
    if (!problem) return
    const one = problem.steps.length === 1
    const ids = add(...asked.map((s, i): EventBody => ({ type: 'attempt', caseId: s.caseId, ...(s.slot && s.slot !== 'FR' ? { slot: s.slot } : {}), rating: all[i], ...(one ? { ms: Math.round(ms) } : {}), mode })))
    const worst = all.includes('forgot') ? 'forgot' : all.includes('slow') ? 'slow' : 'got'
    const next = [...rows, { names: asked.map((s) => CASE_BY_ID.get(s.caseId)!.name).join(', '), ms, rating: worst as Rating }]
    setRows(next)
    saved.current = [...saved.current, ids]
    if (specAt(n + 1)) saveRun(name, { items: specs, rows: next, saved: saved.current })
    else dropRuns(name)
    // Reset on the way out, so nothing is left to undo when the next problem lands.
    if (specAt(n + 1)) { restart(); setN(n + 1); setProblem(null) }
    else { setPhase('done'); onDone(next) }
  }
  const rate = (r: Rating) => {
    if (!problem) return
    const next = [...ratings, r]
    if (next.length === asked.length) finish(next)
    else setRatings(next)
  }

  const spaceDown = useRef<Phase | null>(null)
  useKeys((e, up) => {
    if (e.key === ' ') {
      e.preventDefault()
      if (up) { if (phase === 'ready' && spaceDown.current === 'ready') start(); spaceDown.current = null; return }
      spaceDown.current = phase
      if (phase === 'timing') stop()
      else if (phase === 'setup') { if (setupMode === 'letters') skipToCase(); else setPlaying((on) => !on) }
      return
    }
    if (up) return
    if (phase === 'setup' && e.key === 'ArrowRight') step(1)
    if ((phase === 'setup' || phase === 'ready') && e.key === 'ArrowLeft') step(-1)
    if ((phase === 'setup' || phase === 'ready') && e.key === 'r') restart()
    if ((phase === 'timing' || phase === 'rate') && e.key === 'r') redo()
    if ((phase === 'setup' || phase === 'ready') && e.key === 'u') undoLast()
    if (phase === 'ready' && e.key === 'a') setShown(true)
    if ((phase === 'rate' || (phase === 'ready' && shown)) && e.key === 'w') void replaySolution()
    if (phase === 'rate' && '123'.includes(e.key)) rate(RATINGS[Number(e.key) - 1][0])
  })

  const replaySolution = async () => {
    if (!problem || !cube.current) return
    const mine = ++watching.current
    cube.current.setState(problem.steps[0].start)
    for (const m of [...problem.steps.flatMap((s) => stepMoves(s).flat()), ...problem.finish]) {
      await new Promise((r) => setTimeout(r, pause * 700))
      if (mine !== watching.current) return
      await cube.current?.turn(m, turnMs)
      if (mine !== watching.current) return
    }
  }

  if (phase === 'done') return <Summary title={title} rows={rows} label={doneLabel} after={after} />

  const kind = !problem ? '' : problem.steps.length > 1 ? 'Chained' : 'One case'
  const reveal = shown || phase === 'rate'

  return (
    <div className="practice">
      <Title>{titleAt?.(n) ?? title}</Title>
      <section className="cell count">
        <strong><Digits>{String(n + 1)}</Digits> / {specs.length}</strong>
        <span className="dim">{kind}</span>
        <Back off={!rows.length || phase === 'timing' || phase === 'rate'} onUndo={undoLast} onStartOver={startOver} />
      </section>
      <section className="cell stage">
        <CubeView label="3D cube showing the current position" onReady={(c) => { cube.current = c; setCubeReady(!!c) }} />
        {failed && <p className="note">This problem didn't load. <button className="link" onClick={() => { setN(n); setProblem(null); void getProblem(spec!).then(setProblem, () => setFailed(true)) }}>Try again</button></p>}
        {phase === 'setup' && at === 0 && !failed && <p className="note">Start solved. Yellow up, green front.</p>}
        <button className="link corner" onClick={(e) => { const b = e.currentTarget; const isBack = b.dataset.back === '1'; b.dataset.back = isBack ? '' : '1'; b.textContent = isBack ? 'See back' : 'See front'; cube.current?.lookFrom(isBack ? 'front' : 'back'); b.blur() }}>See back</button>
      </section>
      <aside className="side">
        {(phase === 'setup' || phase === 'ready') && <section className="cell">
          <div className="row"><h2>Setup</h2>{phase === 'setup' && setupMode === 'auto' && <button className="link" onClick={(e) => { setPlaying((on) => !on); e.currentTarget.blur() }}>{playing ? 'Pause' : 'Play'}</button>}{(phase === 'setup' || phase === 'ready') && at > 0 && <button className="link" onClick={(e) => { restart(); e.currentTarget.blur() }}>Restart <kbd>r</kbd></button>}</div>
          {problem ? <Moves moves={problem.setup} at={setupMode === 'letters' && phase === 'setup' && at === 0 ? undefined : at} big onPick={jump} /> : <div className="moves big hold" />}
          <Choice label="How to follow the setup" value={setupMode} options={SETUP_MODES} onChange={(v) => { set('setupMode', v); restart() }} />
        </section>}
        <section className="cell act">
          {phase === 'setup' && setupMode === 'letters' && <button className="solid" onClick={skipToCase}>Setup done <kbd>space</kbd></button>}
          {phase === 'ready' && <button className="solid" onClick={start}>Solve <kbd>space</kbd></button>}
          {phase === 'timing' && <button className="clock" onPointerDown={stop}><Running from={startedAt.current} /></button>}
          {phase === 'rate' && <div className="row"><p className="clock"><Digits>{seconds(ms)}</Digits></p><button className="link" onClick={(e) => { redo(); e.currentTarget.blur() }}>Redo <kbd>r</kbd></button></div>}
          {phase === 'rate' && problem && (
            <div className="choice rate" role="group" aria-label={`How did ${CASE_BY_ID.get(asked[ratings.length]?.caseId)?.name} go?`}>
              {RATINGS.map(([r, text], i) => <button key={r} onClick={() => rate(r)}><kbd>{i + 1}</kbd>{text}</button>)}
            </div>
          )}
          {phase === 'ready' && !shown && <button className="link" onClick={(e) => { setShown(true); e.currentTarget.blur() }}>Show algorithm <kbd>a</kbd></button>}
        </section>
        {reveal && problem && (
          <section className="cell answer">
            <div className="row"><h2>Solution</h2><button className="link" onClick={(e) => { void replaySolution(); e.currentTarget.blur() }}>Watch <kbd>w</kbd></button></div>
            <ol className="steps">
              {problem.steps.map((s, i) => {
                const c = CASE_BY_ID.get(s.caseId)!
                const k = asked.indexOf(s)
                const mine = changed?.steps.includes(i)
                const typical = recent(progress.cases.get(s.caseId)?.times ?? [])
                return (
                  <li key={i} className={phase === 'rate' && k === ratings.length ? 'now' : ''}>
                    <div className="row"><strong>{c.name}</strong>{typical !== null && problem.steps.length === 1 && <span className="dim">usually {seconds(typical, 1)}</span>}{ratings[k] && <span>{RATINGS.find(([r]) => r === ratings[k])![1]}</span>}{k < 0 && <span className="dim">Not learned yet</span>}</div>
                    <Chunks groups={stepMoves(s)} />
                    {phase === 'rate' && telling === i && <Differently key={i} problem={problem} index={i} onUse={(w) => useWay(i, w)} onClose={() => setTelling(null)} />}
                    {phase === 'rate' && telling !== i && (mine
                      ? <div className="row tight"><button className="link" onClick={() => { watching.current++; setProblem(changed!.planned); setChanged(null); setRatings([]) }}>Change back</button><Always step={s} /></div>
                      : <button className="link" onClick={() => setTelling(i)}>Did it differently</button>)}
                  </li>
                )
              })}
            </ol>
          </section>
        )}
      </aside>
    </div>
  )
}

/** Offer to make what you did your algorithm for the case, so later problems expect it. */
function Always({ step: { caseId, slot, moves } }: { step: Problem['steps'][number] }) {
  const progress = useProgress()
  const c = CASE_BY_ID.get(caseId)!
  // On the last layer, which way you turned first was only lining it up.
  let from = 0
  if (c.set === 'oll' || c.set === 'pll') while (moves[from] && 'Uy'.includes(moves[from][0])) from++
  const alg = moves.slice(from).join(' ')
  if (!checkAlg(c, alg, slot).ok) return null
  const standard = slot && slot !== 'FR' ? c.slots![slot] : c.alg
  if (alg === (progress.algs.get(algKey(caseId, slot)) ?? standard)) return <span className="dim">{`Your algorithm for ${c.name}`}</span>
  return <button className="link" onClick={() => add({ type: 'alg', caseId, ...(slot && slot !== 'FR' ? { slot } : {}), alg: alg === standard ? null : alg })}>Always use this</button>
}

/** Ways back in a set. Always takes its space, so nothing moves when it shows. */
export function Back({ off, onUndo, onStartOver }: { off: boolean; onUndo: () => void; onStartOver: () => void }) {
  return (
    <span className={off ? 'row tight off' : 'row tight'}>
      <button className="link" onClick={(e) => { onUndo(); e.currentTarget.blur() }}>Undo last <kbd>u</kbd></button>
      <button className="link" onClick={(e) => { onStartOver(); e.currentTarget.blur() }}>Start over</button>
    </span>
  )
}

export function Summary({ title, rows, label, after, words }: { title: string; rows: Row[]; label: string; words?: Record<Rating, string>; after: readonly (readonly [string, string])[] }) {
  const clean = rows.filter((r) => r.rating === 'got').length
  const { canSave } = useStore()
  return (
    <div className="cases">
      <Title>{title}</Title>
      <section className="cell when"><strong>{clean} of {rows.length} {words ? 'known' : 'clean'}</strong>{canSave ? <span className="dim">{label}</span> : <span className="dim">Not saved. <button className="link" onClick={() => void askPassword()}>Log in to keep this</button></span>}</section>
      <nav className="tabs" aria-label="Next">{after.map(([text, to], i) => <a key={to} className={i === 0 ? 'cell solid' : 'cell'} href={`#/${to}`}>{text}</a>)}</nav>
      <table>
        <thead><tr><th scope="col" className="num">No.</th><th scope="col">Case</th><th scope="col">Result</th><th scope="col" className="r">Time</th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}><td className="num">{String(i + 1).padStart(2, '0')}</td><td>{r.names}</td><td className={r.rating === 'forgot' ? 'bad' : ''}>{(words ?? WORDS)[r.rating]}</td><td className="r">{seconds(r.ms)}</td></tr>)}</tbody>
      </table>
    </div>
  )
}

function stateAfter(p: Problem, count: number) {
  let s = SOLVED
  for (const m of p.setup.slice(0, count)) s = applyMove(s, m)
  return s
}

export function Running({ from }: { from: number }) {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    let id = requestAnimationFrame(function tick() { setNow(performance.now()); id = requestAnimationFrame(tick) })
    return () => cancelAnimationFrame(id)
  }, [])
  return <Digits>{seconds(Math.max(0, now - from), 1)}</Digits>
}
