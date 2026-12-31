import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { parseAlg } from '../cube/alg.ts'
import { chunk } from '../cube/chunks.ts'
import type { Move } from '../cube/cube.ts'

/** Moves in even columns, so your eye can find its place again. `at` marks the current one. With `onPick`, each can be clicked. */
export function Moves({ moves, at, big, onPick }: { moves: readonly Move[]; at?: number; big?: boolean; onPick?: (n: number) => void }) {
  return (
    <ol className={big ? 'moves big' : 'moves'}>
      {moves.map((m, i) => (
        <li key={i} className={at === undefined ? '' : i < at ? 'past' : i === at ? 'now' : ''} aria-current={i === at || undefined}><MoveText move={m} onPick={onPick && (() => onPick(i))} /></li>
      ))}
    </ol>
  )
}

function MoveText({ move, onPick }: { move: Move; onPick?: () => void }) {
  const text = move.replace("'", '′')
  return onPick ? <button onClick={(e) => { onPick(); e.currentTarget.blur() }}>{text}</button> : text
}

/** An algorithm in the pieces you'd drill it in, each kept together on its line. With `onPick`, each move can be clicked. */
export function Chunks({ groups, at, big, onPick }: { groups: readonly (readonly Move[])[]; at?: number; big?: boolean; onPick?: (n: number) => void }) {
  let i = 0
  return (
    <div className={big ? 'chunks big' : 'chunks'}>
      {groups.map((g, k) => <ol key={k}>{g.map((m) => { const n = i++; return <li key={n} className={at === undefined ? '' : n < at ? 'past' : n === at ? 'now' : ''} aria-current={n === at || undefined}><MoveText move={m} onPick={onPick && (() => onPick(n))} /></li> })}</ol>)}
    </div>
  )
}
export const Alg = ({ text, at, big, onPick }: { text: string; at?: number; big?: boolean; onPick?: (n: number) => void }) => <Chunks groups={chunk(parseAlg(text))} at={at} big={big} onPick={onPick} />

export const seconds = (ms: number | null | undefined, digits = 2) => {
  if (ms === null || ms === undefined) return '–'
  if (!Number.isFinite(ms)) return 'DNF'
  // Cut, not rounded, as in competitions. Whole units first, or 2.705 and 0.705 would round different ways.
  const unit = 10 ** (3 - digits)
  const s = (Math.floor(ms / unit + 1e-6) * unit) / 1000
  return s >= 60 ? `${Math.floor(s / 60)}:${(s % 60).toFixed(digits).padStart(digits + 3, '0')}` : s.toFixed(digits)
}

/** Every digit gets the same width, so a running clock doesn't jitter. */
export const Digits = ({ children }: { children: string }) => (
  <span className="digits" aria-label={children}>{[...children].map((ch, i) => <span key={i} aria-hidden="true" className={/\d/.test(ch) ? 'd' : ''}>{ch}</span>)}</span>
)

export function useKeys(handler: (e: KeyboardEvent, up: boolean) => void) {
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    let took = ''
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (document.querySelector('dialog[open]')) return
      if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return
      // Holding a key sends it over and over. If the first one was ours, the rest mustn't scroll the page.
      if (e.repeat) { if (took === e.key) e.preventDefault(); return }
      ref.current(e, e.type === 'keyup')
      if (e.type === 'keydown') took = e.defaultPrevented ? e.key : ''
    }
    addEventListener('keydown', on)
    addEventListener('keyup', on)
    return () => { removeEventListener('keydown', on); removeEventListener('keyup', on) }
  }, [])
}

/** One choice out of a few, as joined cells. The chosen one is solid. */
export function Choice<T extends string>({ value, options, onChange, label }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {options.map(([v, text]) => <button key={v} aria-pressed={v === value} onClick={(e) => { onChange(v); e.currentTarget.blur() }}>{text}</button>)}
    </div>
  )
}

export const Fact = ({ name, children }: { name: string; children: ReactNode }) => (<div className="fact"><dt>{name}</dt><dd>{children}</dd></div>)

let pen: CanvasRenderingContext2D | null = null

/** A page title whose first letter's ink, not its invisible side space, sits exactly on the margin. */
export function Title({ children }: { children: string }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    const align = () => {
      const h = ref.current
      if (!h) return
      pen ??= document.createElement('canvas').getContext('2d')!
      const { fontWeight, fontSize, fontFamily } = getComputedStyle(h)
      pen.font = `${fontWeight} ${fontSize} ${fontFamily}`
      h.style.marginLeft = `${pen.measureText(children[0]).actualBoundingBoxLeft}px`
    }
    align()
    void document.fonts.ready.then(align)
    addEventListener('resize', align)
    return () => removeEventListener('resize', align)
  }, [children])
  return <header className="cell title"><h1 ref={ref}>{children}</h1></header>
}

/** Phones and tablets have no space bar. */
export const TOUCH = matchMedia('(hover: none)').matches
