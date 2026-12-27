import { useMemo } from 'react'
import { currentStage, STAGES } from '../course/plan.ts'
import { averageOf, dayOf, inReview } from '../course/progress.ts'
import { today } from '../course/session.ts'
import { CASE_BY_ID } from '../data/index.ts'
import { exportFile, useStore } from '../store/store.ts'
import { seconds, Title } from './bits.tsx'
import { CaseImage } from './CaseImage.tsx'

export function Today() {
  const { progress: p } = useStore()
  const now = Date.now()
  const t = useMemo(() => today(p, now), [p, dayOf(now)])
  const stage = currentStage(p)
  const done = stage.cases.filter((id) => inReview(p.cases.get(id))).length
  const ao12 = averageOf(p.solves, 12)
  const practiced = p.days.has(dayOf(now))
  const finished = practiced && !t.due.length && !t.fresh.length
  const backedUp = dayOf(Number(p.settings.lastBackup ?? 0)) === dayOf(now)
  const lead = t.due.length ? 'review' : t.fresh.length ? 'learn' : 'solve'

  return (
    <div className="today">
      <Title>Today</Title>
      <section className="cell when">
        <strong>{new Date(now).toLocaleDateString('en-US', { weekday: 'long' })}</strong>
        <span className="dim">{new Date(now).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}</span>
      </section>

      <Line word="Review" lead={lead === 'review'} href="#/review" done={!t.due.length} images={t.due.slice(0, 4)}
        detail={t.due.length ? `${t.due.length} ${t.due.length === 1 ? 'case' : 'cases'} due` : 'Nothing due'} action="Start" />

      {t.learned.map((id) => <Line key={id} word={CASE_BY_ID.get(id)!.name} href={`#/case/${id}`} done images={[id]} detail="Learned today" />)}
      {t.fresh.map((id, i) => (
        <Line key={id} word={CASE_BY_ID.get(id)!.name} lead={lead === 'learn' && i === 0} href={`#/learn/${id}`} images={[id]} detail={`New, ${CASE_BY_ID.get(id)!.group.toLowerCase()}`} action="Learn" />
      ))}

      <Line word="Solve" lead={lead === 'solve'} href="#/timer" images={[]} detail={ao12 ? `Average of 12: ${seconds(ao12)}` : 'Timed solves'} action="Timer" />

      {finished && !backedUp && (
        <div className="line">
          <span className="cell word">Done</span>
          <span className="cell detail">That's today's practice. Your progress is only in this browser, so save a copy.</span>
          <button className="cell go solid" onClick={exportFile}>Back up</button>
        </div>
      )}

      <footer className="cell stage-foot">
        <span className="dim">Stage {stage.id} of {STAGES.length}</span>
        <strong>{stage.name}</strong>
        <span>{stage.about}</span>
        <span className="right">{done} of {stage.cases.length} learned</span>
      </footer>
    </div>
  )
}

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
