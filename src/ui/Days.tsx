import { useEffect, useRef, useState } from 'react'
import { ticks, type Day } from '../course/days.ts'
import { seconds } from './bits.tsx'

export const dayName = (day: string, today: string) => {
  if (day === today) return 'Today'
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}
const AXIS = 48
const EDGE = 8

/** One point for each day's average. Pick a day to see its solves. */
export function Days({ days, view, today, onPick }: { days: Day[]; view: Day; today: string; onPick: (day: string) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [over, setOver] = useState<number | null>(null)
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [])

  const points = days.filter((d): d is Day & { average: number } => d.average !== null)
  const picked = points.findIndex((d) => d.day === view.day)
  const at = over !== null && over < points.length ? over : picked
  const shown = over !== null && points[over] ? points[over] : view

  const all = points.map((d) => d.average)
  // A flat line sits in the middle, and small changes aren't blown up to fill the height.
  const middle = (Math.min(...all) + Math.max(...all)) / 2
  const reach = Math.max(1500, ((Math.max(...all) - Math.min(...all)) / 2) * 1.15)
  const low = middle - reach, high = middle + reach
  const { w, h } = size
  const x = (i: number) => (points.length < 2 ? (AXIS + w - EDGE) / 2 : AXIS + (i / (points.length - 1)) * (w - AXIS - EDGE))
  const y = (ms: number) => EDGE + ((high - ms) / (high - low)) * (h - 2 * EDGE)
  const roomy = points.length < 2 || x(1) - x(0) >= 14
  const nearest = (clientX: number) => {
    const px = clientX - box.current!.getBoundingClientRect().left
    return points.reduce((best, _, i) => (Math.abs(x(i) - px) < Math.abs(x(best) - px) ? i : best), 0)
  }
  const describe = (d: Day) => (d.solves.length ? `${d.average === null ? 'no finished solves' : `${seconds(d.average)} average`}, ${d.solves.length} ${d.solves.length === 1 ? 'solve' : 'solves'}` : 'no solves yet')

  return (
    <section className="cell graph">
      <div className="row">
        <p><strong>{dayName(shown.day, today)}</strong> <span className="dim">{describe(shown)}</span></p>
        {view.day !== today ? <button className="link" onClick={(e) => { onPick(today); e.currentTarget.blur() }}>Back to today</button>
          : points.length < 2 && <span className="dim">Each day you solve adds a point here</span>}
      </div>
      <div ref={box} className="plot" {...(points.length > 1 ? {
        role: 'slider', tabIndex: 0, 'aria-label': 'Average for each day', 'aria-valuemin': 1, 'aria-valuemax': points.length, 'aria-valuenow': Math.max(0, picked) + 1,
        'aria-valuetext': `${dayName(view.day, today)}, ${describe(view)}`,
        onPointerMove: (e) => { if (e.pointerType === 'mouse') setOver(nearest(e.clientX)) },
        onPointerLeave: () => setOver(null),
        onClick: (e) => onPick(points[nearest(e.clientX)].day),
        onKeyDown: (e) => {
          const from = picked < 0 ? points.length : picked
          const to = { ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: points.length - 1 }[e.key]
          if (to === undefined) return
          e.preventDefault()
          onPick(points[Math.min(points.length - 1, Math.max(0, to))].day)
        },
      } satisfies React.HTMLAttributes<HTMLDivElement> : {})}>
        {w > 0 && points.length > 0 && (
          <svg width={w} height={h} aria-hidden="true">
            {ticks(low, high).map((t) => <g key={t}><line className="rule" x1={AXIS} x2={w} y1={Math.round(y(t)) + 0.5} y2={Math.round(y(t)) + 0.5} /><text x={0} y={y(t) + 5}>{seconds(t, t % 1000 ? 1 : 0)}</text></g>)}
            {at >= 0 && points.length > 1 && <line className="at" x1={Math.round(x(at)) + 0.5} x2={Math.round(x(at)) + 0.5} y1={0} y2={h} />}
            <polyline points={points.map((d, i) => `${x(i)},${y(d.average)}`).join(' ')} />
            {points.map((d, i) => (roomy || i === at) && <rect key={d.day} className={i === at ? 'dot now' : 'dot'} x={x(i) - (i === at ? 7 : 4)} y={y(d.average) - (i === at ? 7 : 4)} width={i === at ? 14 : 8} height={i === at ? 14 : 8} />)}
          </svg>
        )}
      </div>
    </section>
  )
}
