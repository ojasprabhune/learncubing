import { useEffect, useMemo, useRef, useState } from 'react'
import { CASE_BY_ID } from '../data/index.ts'
import { lessonProblems, reviewProblems, withYourAlg } from '../course/session.ts'
import type { ProblemSpec } from '../problems/problem.ts'
import { inReview } from '../course/progress.ts'
import { warmUp } from '../problems/client.ts'
import { getRun, type Run } from '../store/runs.ts'
import { add, askPassword, getSnapshot, load, openSettings, sendNow, sync, useStore, watch } from '../store/store.ts'
import { Title } from './bits.tsx'
import { CasePage } from './CasePage.tsx'
import { Cases } from './Cases.tsx'
import { Known } from './Known.tsx'
import { Login } from './Login.tsx'
import { Practice } from './Practice.tsx'
import { Recognize } from './Recognize.tsx'
import { go, useRoute } from './router.ts'
import { Settings } from './Settings.tsx'
import { Timer } from './Timer.tsx'
import { Today } from './Today.tsx'

const TABS = [['today', 'Today'], ['cases', 'Cases'], ['timer', 'Timer']] as const
const TAB_OF: Record<string, string> = { case: 'cases', learn: 'today', practice: 'today', review: 'today', recognize: 'today', known: 'cases' }

export function App() {
  const { ready, fetching, error, progress, canSave, asking, settingsOpen, offline } = useStore()
  const [page = 'today', arg, extra] = useRoute()
  useEffect(() => { void load(); watch(); setTimeout(() => void warmUp(), 800) }, [])
  useEffect(() => { scrollTo(0, 0); sendNow() }, [page, arg])
  // Settings used to be a page, so an old link to it opens the popup over Today.
  useEffect(() => { if (page === 'settings') { openSettings(); location.replace('#/today') } }, [page])
  if (!ready) return fetching ? <p className="cell bar" role="status">Getting your progress. The server can take a minute to wake up.</p> : null
  const isNew = canSave && !progress.settings.started && progress.cases.size === 0 && page === 'today'
  return (
    <>
      <nav className={canSave ? 'top' : 'top out'} aria-label="Main">
        <a className="cell brand" href="#/today">Learn Cubing</a>
        {TABS.map(([id, name]) => <a key={id} className="cell" href={`#/${id}`} aria-current={(TAB_OF[page] ?? page) === id ? 'page' : undefined}>{name}</a>)}
        <button className="cell" aria-haspopup="dialog" onClick={openSettings}>Settings</button>
        {!canSave && <button className="cell login" onClick={() => void askPassword()}>Log in</button>}
      </nav>
      {error && <p className="cell bar bad" role="alert">{error}</p>}
      {settingsOpen && <Settings />}
      {asking && <Login />}
      <main>{isNew && offline ? <Unreached /> : isNew ? <Known first /> : <Page page={page} arg={arg} extra={extra} />}</main>
    </>
  )
}

/** Logged in, but nothing here and no answer from the server. You may well have progress, so don't start you over. */
function Unreached() {
  const [trying, setTrying] = useState(false)
  return (
    <div className="empty"><Title>No connection</Title><p className="cell bar">Your progress is on the server, and it didn't answer. {trying ? 'Trying again. This can take a minute.' : <button className="link" onClick={() => { setTrying(true); void sync().finally(() => setTrying(false)) }}>Try again</button>}</p></div>
  )
}

function Page({ page, arg, extra }: { page: string; arg?: string; extra?: string }) {
  switch (page) {
    case 'cases': return <Cases set={arg} />
    case 'case': return <CasePage key={arg} id={arg!} />
    case 'learn': return <CasePage key={arg} id={arg!} lesson />
    case 'practice': return CASE_BY_ID.has(arg!) ? <Lesson key={`${arg}/${extra}`} id={arg!} page={Number(extra ?? 0)} /> : <Cases />
    case 'review': return <Review />
    case 'recognize': return <Recognize />
    case 'known': return <Known />
    case 'timer': return <Timer />
    default: return <Today />
  }
}

/** Freeze the problem list when a run starts, so ratings don't reshuffle it halfway. */
const useOnce = <T,>(make: () => T): T => useMemo(make, [])

/** The set you left halfway, or a new one. */
const pickUp = (name: string, make: () => ProblemSpec[]): Run<ProblemSpec> => {
  const kept = getRun<ProblemSpec>(name)
  if (!kept || !kept.items.every((s) => s.parts.every((x) => CASE_BY_ID.has(x.caseId)))) return { items: make(), rows: [], saved: [] }
  // You may have swapped an algorithm since.
  const p = getSnapshot().progress
  return { ...kept, items: kept.items.map((s) => ({ ...s, parts: s.parts.map(({ caseId, slot }) => withYourAlg(p, { caseId, ...(slot ? { slot } : {}) })) })) }
}

function Lesson({ id, page }: { id: string; page: number }) {
  const name = `lesson/${id}/${page}`
  const run = useOnce(() => pickUp(name, () => lessonProblems(getSnapshot().progress, id, page)))
  const specs = run.items
  const c = CASE_BY_ID.get(id)!
  // From the first older case on, the title would give the answer away.
  const alone = specs.findIndex((s) => s.parts.some((x) => x.caseId !== id))
  return (
    <Practice title={c.name} titleAt={(n) => (alone < 0 || n < alone ? c.name : 'Mixed')} name={name} run={run} mode="lesson" doneLabel={`${c.name} is in your reviews now.`} onDone={() => {
      if (!getSnapshot().progress.cases.get(id)?.learned) add({ type: 'learned', caseId: id })
      sendNow()
    }} after={[['More problems', `practice/${id}/${page + 1}`], ['Today', 'today']]} />
  )
}

function Review() {
  const started = useRef(Date.now())
  const run = useOnce(() => pickUp('review', () => reviewProblems(getSnapshot().progress, started.current)))
  if (!run.items.length) {
    const any = [...getSnapshot().progress.cases.values()].some(inReview)
    return <div className="empty"><Title>Nothing due</Title><p className="cell bar">{any ? 'Your next cases come back tomorrow or later.' : 'Learn a case first, and it will come back here.'} <button className="link" onClick={() => go('today')}>Back to today</button></p></div>
  }
  return <Practice title="Review" name="review" run={run} mode="review" doneLabel="Review finished." onDone={sendNow} after={[['Today', 'today']]} />
}
