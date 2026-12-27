import { bonusOpen, STAGE_OF } from '../course/plan.ts'
import { algKey, inReview, levelOf, recent, type Level } from '../course/progress.ts'
import { SETS } from '../data/index.ts'
import { useProgress } from '../store/store.ts'
import { seconds, Title } from './bits.tsx'
import { CaseImage } from './CaseImage.tsx'

const LEVEL: Record<Level, string> = { new: '', learning: 'Learning', known: 'Known', solid: 'Solid' }

const dueText = (due: Date) => {
  const days = Math.ceil((due.getTime() - Date.now()) / 86_400_000)
  return days <= 0 ? 'Today' : days === 1 ? 'Tomorrow' : days < 60 ? `${days} days` : `${Math.round(days / 30)} months`
}

export function Cases({ set = 'pll' }: { set?: string }) {
  const p = useProgress()
  const current = SETS.find((s) => s.id === set) ?? SETS[0]
  const groups = [...new Set(current.cases.map((c) => c.group))]
  let n = 0
  return (
    <div className="cases">
      <Title>{current.name}</Title>
      <section className="cell when"><strong>{current.cases.filter((c) => inReview(p.cases.get(c.id))).length} of {current.cases.length}</strong><span className="dim">{current.full}</span></section>
      <nav className="tabs" aria-label="Algorithm sets">
        {SETS.map((s) => <a key={s.id} className="cell" href={`#/cases/${s.id}`} aria-current={s.id === current.id ? 'page' : undefined}>{s.name}</a>)}
        <a className="cell push" href="#/known">Mark what I know</a>
      </nav>
      {(current.id === 'coll' || current.id === 'wv') && !bonusOpen(p) && <p className="cell bar">These join your lessons once you average 15 seconds. You can open any of them now, or unlock them in <a href="#/settings">Settings</a>.</p>}
      <table>
        <thead><tr><th scope="col" className="num">No.</th><th scope="col" className="pic"><span className="sr">Picture</span></th><th scope="col">Case</th><th scope="col">Algorithm</th><th scope="col" className="r wide">Stage</th><th scope="col">Level</th><th scope="col" className="r">Time</th><th scope="col" className="r wide">Next review</th></tr></thead>
        {groups.map((g) => (
          <tbody key={g}>
            <tr className="group"><th scope="rowgroup" colSpan={8}>{g}</th></tr>
            {current.cases.filter((c) => c.group === g).map((c) => {
              const k = p.cases.get(c.id)
              n++
              return (
                <tr key={c.id} onClick={() => { location.hash = `/case/${c.id}` }}>
                  <td className="num">{String(n).padStart(2, '0')}</td>
                  <td className="pic"><CaseImage c={c} /></td>
                  <td><a href={`#/case/${c.id}`}>{c.name}</a></td>
                  <td className="alg">{(p.algs.get(algKey(c.id)) ?? c.alg).replaceAll("'", '′')}</td>
                  <td className="r wide dim">{STAGE_OF.get(c.id)}</td>
                  <td className={k?.lastRating === 'forgot' ? 'bad' : ''}>{LEVEL[levelOf(k)]}</td>
                  <td className="r">{k?.times.length ? seconds(recent(k.times), 1) : ''}</td>
                  <td className="r wide">{inReview(k) && k!.card ? dueText(k!.card.due) : ''}</td>
                </tr>
              )
            })}
          </tbody>
        ))}
      </table>
    </div>
  )
}
