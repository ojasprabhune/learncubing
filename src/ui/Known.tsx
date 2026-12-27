import { useState } from 'react'
import { bonusOpen } from '../course/plan.ts'
import { inReview } from '../course/progress.ts'
import { SETS } from '../data/index.ts'
import type { EventBody } from '../store/events.ts'
import { add, edit, getSnapshot, sendNow, useProgress } from '../store/store.ts'
import { Title } from './bits.tsx'
import { CaseImage } from './CaseImage.tsx'
import { go } from './router.ts'

/** Tick what you already know. Shown first to anyone new. */
export function Known({ first }: { first?: boolean }) {
  const p = useProgress()
  const sets = SETS.filter((s) => s.id === 'pll' || s.id === 'oll' || s.id === 'f2l' && !first || (!first && bonusOpen(p) && (s.id === 'coll' || s.id === 'wv')))
  // Only what you touched, so logging in partway never undoes what was saved before.
  const [touched, setTouched] = useState(() => new Map<string, boolean>())
  const isOn = (id: string) => touched.get(id) ?? inReview(p.cases.get(id))
  const mark = (ids: string[], value: boolean) => setTouched((t) => new Map([...t, ...ids.map((id) => [id, value] as const)]))
  const count = sets.flatMap((s) => s.cases).filter((c) => isOn(c.id)).length
  const save = () => edit(() => {
    const { cases } = getSnapshot().progress
    const changes = [...touched].flatMap(([caseId, known]): EventBody[] => (inReview(cases.get(caseId)) === known || cases.get(caseId)?.learned ? [] : [{ type: 'known', caseId, known }]))
    add(...changes, { type: 'setting', key: 'started', value: true })
    sendNow()
    go('today')
  })
  return (
    <div className="known">
      <Title>{first ? 'What do you know?' : 'What I know'}</Title>
      <section className="cell when"><strong>{count} marked</strong><span className="dim">Tap every case you can already solve from memory. Lessons skip those. You can change this any time.</span></section>
      {sets.map((s) => (
        <section key={s.id} className="tick">
          <div className="cell bar row"><h2>{s.name}</h2><button className="link" onClick={() => mark(s.cases.map((c) => c.id), !s.cases.every((c) => isOn(c.id)))}>{s.cases.every((c) => isOn(c.id)) ? 'Clear all' : 'Mark all'}</button></div>
          <div className="tiles">{s.cases.map((c) => <button key={c.id} aria-pressed={isOn(c.id)} onClick={() => mark([c.id], !isOn(c.id))}><CaseImage c={c} /><span>{c.name}</span></button>)}</div>
        </section>
      ))}
      <div className="cell stick"><button className="solid" onClick={save}>{!first ? 'Save' : count ? `Begin with ${count} marked` : "Begin, I don't know any of these"}</button></div>
    </div>
  )
}
