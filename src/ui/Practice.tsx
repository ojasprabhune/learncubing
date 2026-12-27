import { useCallback, useEffect, useRef, useState } from 'react'
import { applyMove, SOLVED } from '../cube/cube.ts'
import { invertMove } from '../cube/alg.ts'
import { chunk } from '../cube/chunks.ts'
import { CASE_BY_ID } from '../data/index.ts'
import type { Mode } from '../course/session.ts'
import { recent } from '../course/progress.ts'
import { getProblem } from '../problems/client.ts'
import type { Problem, ProblemSpec } from '../problems/problem.ts'
import type { EventBody, Rating } from '../store/events.ts'
import { add, askPassword, set, useProgress, useSetting, useStore } from '../store/store.ts'
import type { Cube3D } from '../view/Cube3D.ts'
import { Chunks, Choice, Digits, Moves, seconds, Title, useKeys } from './bits.tsx'
import { Camera } from '../vision/camera.ts'
import { CameraPanel } from './CameraPanel.tsx'
import { CubeView } from './CubeView.tsx'
import { useCamera } from './useCamera.ts'

type SetupMode = 'camera' | 'auto' | 'letters'
type Phase = 'setup' | 'ready' | 'timing' | 'rate' | 'done'
const SETUP_MODES: readonly (readonly [SetupMode, string])[] = [['auto', 'Auto'], ['letters', 'Letters'], ...(Camera.available ? [['camera', 'Camera'] as const] : [])]
const RATINGS: readonly (readonly [Rating, string])[] = [['got', 'Got it'], ['slow', 'Slow'], ['forgot', 'Forgot']]

const WORDS = Object.fromEntries(RATINGS) as Record<Rating, string>

interface Row { names: string; ms: number; rating: Rating }

export function Practice({ title, titleAt, specs, mode, onDone, doneLabel, after }: {
  title: string
  /** The title for one problem, when naming the case would give it away. */
  titleAt?: (n: number) => string
  specs: ProblemSpec[]
  mode: Mode
  onDone: (rows: Row[]) => void
  doneLabel: string
  /** Where to go next, as [label, route]. The first is the main one. */
  after: readonly (readonly [string, string])[]
}) {
  const progress = useProgress()
  const setupMode = useSetting<SetupMode>('setupMode', 'auto')
  const pause = useSetting('pause', 0.4)
  const [n, setN] = useState(0)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [failed, setFailed] = useState(false)
  const [phase, setPhase] = useState<Phase>('setup')
  const [at, setAt] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [ms, setMs] = useState(0)
  const [shown, setShown] = useState(false)
  const [ratings, setRatings] = useState<Rating[]>([])
  const [rows, setRows] = useState<Row[]>([])
  const [take, setTake] = useState(0)
  const [skips, setSkips] = useState(0)
  const [quiet, setQuiet] = useState(false)
  const cube = useRef<Cube3D | null>(null)
  const [cubeReady, setCubeReady] = useState(false)
  const startedAt = useRef(0)
  const turning = useRef(false)
  // Which run-through of the setup we're on, so a turn that lands after a restart is ignored.
  const latest = useRef(0)
  latest.current = take

  const specAt = useCallback((i: number): ProblemSpec | undefined => specs[i], [specs])
  const spec = specAt(n)

  useEffect(() => {
    if (!spec) return
    let live = true
    setProblem(null)
    setFailed(false)
    getProblem(spec).then((p) => live && setProblem(p), () => live && setFailed(true))
    // Stay two ahead so the next one is instant.
    for (const i of [n + 1, n + 2]) { const s = specAt(i); if (s) void getProblem(s).catch(() => {}) }
    return () => { live = false }
  }, [spec, n, specAt])

  const restart = useCallback(() => {
    // Paint right here, not in a later effect, or a fast key press gets painted over.
    turning.current = false
    cube.current?.setState(SOLVED)
    setPhase('setup'); setAt(0); setPlaying(true); setMs(0); setShown(false); setRatings([]); setTake((t) => t + 1)
  }, [])


  const following = setupMode === 'camera' && phase === 'setup' && !!problem
  const cam = useCamera(setupMode === 'camera', following ? problem!.setup : null, take * 1000 + skips, at)
  const strays = following && cam.status === 'following' ? cam.report?.wrong ?? [] : []
  const strayKey = strays.join(' ')

  const turnMs = Math.round(Math.min(260, 120 + pause * 260))
  const forward = useCallback(async () => {
    if (!problem || turning.current || at >= problem.setup.length) return
    turning.current = true
    const now = take
    await cube.current?.turn(problem.setup[at], turnMs)
    if (now !== latest.current) return
    turning.current = false
    setAt(at + 1)
  }, [problem, at, turnMs, take])
  const back = useCallback(async () => {
    if (!problem || turning.current || at === 0) return
    setPlaying(false)
    turning.current = true
    const now = take
    await cube.current?.turn(invertMove(problem.setup[at - 1]), turnMs)
    if (now !== latest.current) return
    turning.current = false
    setAt(at - 1)
  }, [problem, at, turnMs, take])

  // Show the next turn, then make it after the pause.
  useEffect(() => {
    if (!problem || phase !== 'setup' || !cubeReady) return
    if (at >= problem.setup.length) { setPhase('ready'); return }
    if (setupMode === 'letters') return
    // After a wrong turn the arrow shows how to undo it instead.
    if (strayKey) return
    cube.current?.showArrow(problem.setup[at])
    if (setupMode !== 'auto' || !playing) return
    // The first turn waits longer, so you can get your hands in place.
    const t = setTimeout(() => void forward(), at === 0 ? 1400 : pause * 1000)
    return () => clearTimeout(t)
  }, [problem, phase, at, setupMode, playing, pause, forward, cubeReady, strayKey])

  // The camera saw the next turn made: the cube on screen makes it too.
  useEffect(() => {
    if (following && cam.status === 'following' && !strayKey && cam.report && cam.report.done > at) void forward()
  }, [following, cam.status, cam.report, strayKey, at, forward])
  // The camera saw a wrong turn: that side flashes red, then a green arrow shows the undo.
  useEffect(() => {
    if (!strayKey || !cubeReady) return
    const bad = strayKey.split(' ').at(-1)!
    cube.current?.flash(bad, 'wrong')
    const t = setTimeout(() => cube.current?.showArrow(invertMove(bad), 'go'), 650)
    return () => clearTimeout(t)
  }, [strayKey, cubeReady])
  // Nothing has changed for a while: offer a way to carry on.
  useEffect(() => {
    setQuiet(false)
    if (!following || cam.status !== 'following') return
    const t = setTimeout(() => setQuiet(true), 7000)
    return () => clearTimeout(t)
  }, [following, cam.status, at, take, strayKey])
  // After "I did that turn", follow again from the new place, once the count has caught up.
  const [resume, setResume] = useState(false)
  const skip = async () => { await forward(); setResume(true) }
  useEffect(() => { if (resume) { setResume(false); setSkips((n) => n + 1) } }, [resume])

  const skipToCase = () => {
    if (!problem) return
    cube.current?.setState(stateAfter(problem, problem.setup.length))
    setAt(problem.setup.length)
    setPhase('ready')
  }
  const start = () => { startedAt.current = performance.now(); setPhase('timing') }
  const stop = () => { setMs(performance.now() - startedAt.current); setPhase('rate') }

  const finish = (all: Rating[]) => {
    if (!problem) return
    const one = problem.steps.length === 1
    add(...problem.steps.map((s, i): EventBody => ({ type: 'attempt', caseId: s.caseId, ...(s.slot && s.slot !== 'FR' ? { slot: s.slot } : {}), rating: all[i], ...(one ? { ms: Math.round(ms) } : {}), mode })))
    const worst = all.includes('forgot') ? 'forgot' : all.includes('slow') ? 'slow' : 'got'
    const next = [...rows, { names: problem.steps.map((s) => CASE_BY_ID.get(s.caseId)!.name).join(', '), ms, rating: worst as Rating }]
    setRows(next)
    // Reset on the way out, so nothing is left to undo when the next problem lands.
    if (specAt(n + 1)) { restart(); setN(n + 1); setProblem(null) }
    else { setPhase('done'); onDone(next) }
  }
  const rate = (r: Rating) => {
    if (!problem) return
    const next = [...ratings, r]
    if (next.length === problem.steps.length) finish(next)
    else setRatings(next)
  }

  const spaceDown = useRef<Phase | null>(null)
  useKeys((e, up) => {
    if (e.key === ' ') {
      e.preventDefault()
      if (up) { if (phase === 'ready' && spaceDown.current === 'ready') start(); spaceDown.current = null; return }
      spaceDown.current = phase
      if (phase === 'timing') stop()
      else if (phase === 'setup') { if (setupMode === 'letters') skipToCase(); else setPlaying(!playing) }
      return
    }
    if (up) return
    if (phase === 'setup' && e.key === 'ArrowRight') { setPlaying(false); void forward() }
    if (phase === 'setup' && e.key === 'ArrowLeft') void back()
    if ((phase === 'setup' || phase === 'ready') && e.key === 'r') restart()
    if (phase === 'ready' && e.key === 'a') setShown(true)
    if (phase === 'rate' && '123'.includes(e.key)) rate(RATINGS[Number(e.key) - 1][0])
  })

  const replaySolution = async () => {
    if (!problem || !cube.current) return
    cube.current.setState(problem.steps[0].start)
    for (const m of [...problem.steps.flatMap((s) => [...s.align, ...s.moves]), ...problem.finish]) {
      if (!cube.current) return
      cube.current.showArrow(m)
      await new Promise((r) => setTimeout(r, pause * 700))
      await cube.current?.turn(m, turnMs)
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
      </section>
      <section className="cell stage">
        <CubeView label="3D cube showing the current position" onReady={(c) => { cube.current = c; setCubeReady(!!c) }} />
        {failed && <p className="note">This problem didn't load. <button className="link" onClick={() => { setN(n); setProblem(null); void getProblem(spec!).then(setProblem, () => setFailed(true)) }}>Try again</button></p>}
        {phase === 'setup' && at === 0 && !failed && <p className="note">Start solved. Yellow up, green front.</p>}
        <button className="link corner" onClick={(e) => { const b = e.currentTarget; const isBack = b.dataset.back === '1'; b.dataset.back = isBack ? '' : '1'; b.textContent = isBack ? 'See back' : 'See front'; cube.current?.lookFrom(isBack ? 'front' : 'back'); b.blur() }}>See back</button>
      </section>
      <aside className="side">
        {(phase === 'setup' || phase === 'ready') && <section className="cell">
          <div className="row"><h2>Setup</h2>{phase === 'setup' && setupMode === 'auto' && <button className="link" onClick={(e) => { setPlaying(!playing); e.currentTarget.blur() }}>{playing ? 'Pause' : 'Play'}</button>}{(phase === 'setup' || phase === 'ready') && at > 0 && <button className="link" onClick={(e) => { restart(); e.currentTarget.blur() }}>Restart</button>}</div>
          {problem ? <Moves moves={problem.setup} at={setupMode === 'letters' && phase === 'setup' ? undefined : at} big /> : <div className="moves big hold" />}
          <Choice label="How to follow the setup" value={setupMode} options={SETUP_MODES} onChange={(v) => { set('setupMode', v); restart() }} />
        </section>}
        {setupMode === 'camera' && <CameraPanel cam={cam} active={following} stuck={quiet && !strayKey} onSkip={() => void skip()} />}
        <section className="cell act">
          {phase === 'setup' && setupMode === 'letters' && <button className="solid" onClick={skipToCase}>Setup done <kbd>space</kbd></button>}
          {phase === 'ready' && <button className="solid" onClick={start}>Solve <kbd>space</kbd></button>}
          {phase === 'timing' && <button className="clock" onPointerDown={stop}><Running from={startedAt.current} /></button>}
          {phase === 'rate' && <p className="clock"><Digits>{seconds(ms)}</Digits></p>}
          {phase === 'rate' && problem && (
            <div className="choice rate" role="group" aria-label={`How did ${CASE_BY_ID.get(problem.steps[ratings.length]?.caseId)?.name} go?`}>
              {RATINGS.map(([r, text], i) => <button key={r} onClick={() => rate(r)}><kbd>{i + 1}</kbd>{text}</button>)}
            </div>
          )}
          {phase === 'ready' && !shown && <button className="link" onClick={(e) => { setShown(true); e.currentTarget.blur() }}>Show algorithm <kbd>a</kbd></button>}
        </section>
        {reveal && problem && (
          <section className="cell answer">
            <div className="row"><h2>Solution</h2><button className="link" onClick={(e) => { void replaySolution(); e.currentTarget.blur() }}>Watch</button></div>
            <ol className="steps">
              {problem.steps.map((s, i) => {
                const c = CASE_BY_ID.get(s.caseId)!
                const typical = recent(progress.cases.get(s.caseId)?.times ?? [])
                return (
                  <li key={i} className={phase === 'rate' && i === ratings.length ? 'now' : ''}>
                    <div className="row"><strong>{c.name}</strong>{typical !== null && problem.steps.length === 1 && <span className="dim">usually {seconds(typical, 1)}</span>}{ratings[i] && <span>{RATINGS.find(([r]) => r === ratings[i])![1]}</span>}</div>
                    <Chunks groups={[...(s.align.length ? [s.align] : []), ...chunk(s.moves)]} />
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
export type { Row }
