// Where you are in a set of problems, so leaving halfway doesn't start it over.
// The results themselves are events. This is only your place, kept in this browser.
// A visitor's place lasts until the page closes, like everything else they do.
import type { Rating } from './events.ts'
import { getToken } from './server.ts'

export interface Row { names: string; ms: number; rating: Rating }
/** What's been answered so far: one row for each finished item, and the events it saved. */
export interface Run<T> { items: T[]; rows: Row[]; saved: string[][] }
type Kept = Run<unknown> & { day: string }

const KEY = 'learncubing-runs'
let visit: Record<string, Kept> = {}

function all(): Record<string, Kept> {
  if (!getToken()) return visit
  try { return (JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}) as Record<string, Kept> } catch { return {} }
}
function keep(runs: Record<string, Kept>) {
  if (!getToken()) { visit = runs; return }
  try { localStorage.setItem(KEY, JSON.stringify(runs)) } catch { /* Full or blocked. You'd only lose your place. */ }
}
const today = () => new Date().toLocaleDateString('en-CA')
/** A lesson waits for you. Reviews and recognizing are picked fresh each day. */
const current = (name: string, r: Kept) => name.startsWith('lesson/') || r.day === today()

export function getRun<T>(name: string): Run<T> | null {
  const r = all()[name]
  return r && Array.isArray(r.items) && r.rows?.length > 0 && r.rows.length < r.items.length && r.saved?.length === r.rows.length && current(name, r) ? (r as Kept & Run<T>) : null
}
export function saveRun<T>(name: string, run: Run<T>) {
  const runs = Object.fromEntries(Object.entries(all()).filter(([k, r]) => current(k, r)))
  keep({ ...runs, [name]: { ...run, day: today() } })
}
export function dropRuns(prefix = '') {
  keep(Object.fromEntries(Object.entries(all()).filter(([k]) => !k.startsWith(prefix))))
}
