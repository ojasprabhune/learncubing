import { useMemo } from 'react'
import { bonusOpen, currentStage, STAGES } from '../course/plan.ts'
import { dayOf, inReview } from '../course/progress.ts'
import { today } from '../course/session.ts'
import { CASE_BY_ID } from '../data/index.ts'
import { getRun } from '../store/runs.ts'
import { exportFile, useStore } from '../store/store.ts'
import { Title } from './bits.tsx'
import { CaseImage } from './CaseImage.tsx'

export function Today() {
  const { progress: p, waiting, offline, canSave } = useStore()
  const now = Date.now()
  const t = useMemo(() => today(p, now), [p, dayOf(now)])
  const stage = currentStage(p)
  const done = stage.cases.filter((id) => inReview(p.cases.get(id))).length
  const practiced = p.days.has(dayOf(now))
  const blank = ![...p.cases.values()].some(inReview)
  const finished = practiced && !t.due.length && !t.fresh.length && t.recognize !== 'todo'
  const left = { recognize: getRun('recognize'), review: getRun('review') }
  const lead = t.recognize === 'todo' ? 'recognize' : t.due.length ? 'review' : 'learn'

  return (
    <div className="today">
      <Title>Today</Title>
      <section className="cell when">
        <strong>{new Date(now).toLocaleDateString('en-US', { weekday: 'long' })}</strong>
        <span className="dim">{new Date(now).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}</span>
        {canSave && !blank && <a className="link" href="#/known">Mark what I know</a>}
      </section>

      {canSave && blank && <Line word="Known" href="#/known" images={[]} detail="Nothing marked yet. Mark the cases you can already do, so lessons skip them." action="Mark" />}
      {t.recognize && <Line word="Recognize" lead={lead === 'recognize'} href="#/recognize" done={t.recognize === 'done'} images={[]} detail={t.recognize === 'done' ? 'Done for today' : left.recognize ? soFar(left.recognize) : `${t.round} quick cases on screen, no cube needed`} action={left.recognize ? 'Continue' : 'Start'} />}
      <Line word="Review" lead={lead === 'review'} href="#/review" done={!t.due.length} images={t.due.slice(0, 4)}
        detail={t.due.length ? `${left.review ? `${soFar(left.review)}, ` : ''}${t.due.length} ${t.due.length === 1 ? 'case' : 'cases'} due` : blank ? 'Empty for now. Cases come back here after you learn them.' : 'Nothing due'} action={left.review ? 'Continue' : 'Start'} />

      {t.learned.map((id) => <Line key={id} word={CASE_BY_ID.get(id)!.name} href={`#/case/${id}`} done images={[id]} detail="Learned today" />)}
      {t.fresh.map((id, i) => {
        const run = getRun(`lesson/${id}/0`)
        return <Line key={id} word={CASE_BY_ID.get(id)!.name} lead={lead === 'learn' && i === 0} href={run ? `#/practice/${id}` : `#/learn/${id}`} images={[id]} detail={run ? soFar(run) : 'New case, then 12 practice problems'} action={run ? 'Continue' : 'Learn'} />
      })}

      {finished && <Line word="Done" href="#/timer" images={[]} detail="That's today. If you have time left, solve." action="Timer" />}

      {finished && offline && waiting > 0 && (
        <div className="line">
          <span className="cell word">Not sent</span>
          <span className="cell detail">Today's results haven't reached the server yet, so save a copy.</span>
          <button className="cell go solid" onClick={exportFile}>Back up</button>
        </div>
      )}

      <footer className="cell stage-foot">
        <span className="dim">Stage {stage.id} of {STAGES.length - (bonusOpen(p) ? 0 : 1)}</span>
        <strong>{stage.name}</strong>
        <span>{stage.about}</span>
        <span className="right">{done} of {stage.cases.length} learned</span>
      </footer>
    </div>
  )
}

const soFar = (r: { rows: unknown[]; items: unknown[] }) => `${r.rows.length} of ${r.items.length} done`

function Line({ word, detail, images, href, action, lead, done }: { word: string; detail: string; images: string[]; href: string; action?: string; lead?: boolean; done?: boolean }) {
  return (
    <a className={`line${lead ? ' lead' : ''}${done ? ' done' : ''}`} href={href} aria-disabled={done && !action ? true : undefined}>
      <span className="cell word">{word}</span>
      {images.map((id) => <span className="cell pic" key={id}><CaseImage c={CASE_BY_ID.get(id)!} /></span>)}
      <span className="cell detail">{detail}</span>
      {action && !done && <span className="cell go">{action}</span>}
    </a>
  )
}
