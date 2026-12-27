import { useState } from 'react'
import { inReview } from '../course/progress.ts'
import { SETS } from '../data/index.ts'
import type { EventBody } from '../store/events.ts'
import { add, useProgress } from '../store/store.ts'
import { Title } from './bits.tsx'
import { CaseImage } from './CaseImage.tsx'
import { go } from './router.ts'

/** Tick what you already know. Shown first to anyone new. */
export function Known({ first }: { first?: boolean }) {
  const p = useProgress()
  const sets = SETS.filter((s) => s.id === 'pll' || s.id === 'oll' || (!first && s.id !== 'adv'))
  const [on, setOn] = useState(() => new Set([...p.cases].filter(([, c]) => inReview(c)).map(([id]) => id)))
  const flip = (id: string) => { const next = new Set(on); if (!next.delete(id)) next.add(id); setOn(next) }
  const save = () => {
    const changes = sets.flatMap((s) => s.cases).flatMap((c): EventBody[] => {
      const was = inReview(p.cases.get(c.id))
      return was === on.has(c.id) || p.cases.get(c.id)?.learned ? [] : [{ type: 'known', caseId: c.id, known: !was }]
    })
    add(...changes, { type: 'setting', key: 'started', value: true })
    go('today')
  }
  return (
    <div className="known">
      <Title>{first ? 'What do you know?' : 'What I know'}</Title>
      <section className="cell when"><strong>{on.size} marked</strong><span className="dim">You'll review these instead of learning them</span></section>
      {sets.map((s) => (
        <section key={s.id} className="tick">
          <div className="cell bar row"><h2>{s.name}</h2><button className="link" onClick={() => { const all = s.cases.every((c) => on.has(c.id)); const next = new Set(on); s.cases.forEach((c) => (all ? next.delete(c.id) : next.add(c.id))); setOn(next) }}>{s.cases.every((c) => on.has(c.id)) ? 'Clear all' : 'Mark all'}</button></div>
          <div className="tiles">{s.cases.map((c) => <button key={c.id} aria-pressed={on.has(c.id)} onClick={() => flip(c.id)}><CaseImage c={c} /><span>{c.name}</span></button>)}</div>
        </section>
      ))}
      <div className="cell stick"><button className="solid" onClick={save}>{first ? 'Begin' : 'Save'}</button></div>
    </div>
  )
}
