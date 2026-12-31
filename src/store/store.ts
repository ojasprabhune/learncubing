import { dropRuns } from './runs.ts'
import { useSyncExternalStore } from 'react'
import { apply, emptyProgress, replay, type Progress } from '../course/progress.ts'
import { markSent, readAll, wipe, write } from './db.ts'
import { isLogEvent, type EventBody, type LogEvent } from './events.ts'
import { getToken, pull, push, Refused, TOKEN_KEY, Unreachable, WrongPassword } from './server.ts'

interface Snapshot {
  ready: boolean
  /** First time in this browser: your progress is still on its way from the server. */
  fetching: boolean
  events: LogEvent[]
  progress: Progress
  error: string | null
  /** Logged in, so changes are saved. */
  canSave: boolean
  /** Saved here but not on the server yet. */
  waiting: number
  /** The last try to reach the server failed. */
  offline: boolean
  /** The password box is open. */
  asking: boolean
  /** The settings popup is open. */
  settingsOpen: boolean
}

let snap: Snapshot = { ready: false, fetching: false, events: [], progress: emptyProgress(), error: null, canSave: !!getToken(), waiting: 0, offline: false, asking: false, settingsOpen: false }
const listeners = new Set<() => void>()
const publish = (next: Partial<Snapshot>) => {
  snap = { ...snap, ...next }
  listeners.forEach((f) => f())
}

export const getSnapshot = () => snap
export const useStore = () => useSyncExternalStore((f) => (listeners.add(f), () => listeners.delete(f)), getSnapshot)
export const useProgress = () => useStore().progress

const waiting = new Set<string>()
let cursor = 0
/** What a visitor does. It lasts until they leave, or is saved if they log in. */
let visit: LogEvent[] = []

const inOrder = (events: LogEvent[]) => events.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))
const show = (events: LogEvent[], rest: Partial<Snapshot> = {}) => publish({ events, progress: replay(events), waiting: waiting.size, ...rest })

export async function load() {
  try {
    const saved = await readAll()
    saved.waiting.forEach((id) => waiting.add(id))
    cursor = saved.cursor
    if (!snap.canSave && saved.events.length && !waiting.size) {
      // Logged out in lifefolders since last time. The server has all of this.
      await wipe()
      cursor = 0
      saved.events = []
    }
    if (snap.canSave) void navigator.storage?.persist?.()
    // Nothing here yet. Wait, or you'd be treated as someone just starting out.
    if (snap.canSave && !saved.events.length) {
      publish({ fetching: true })
      await sync()
      publish({ ready: true, fetching: false })
      return
    }
    show(saved.events, { ready: true })
  } catch {
    publish({ ready: true, error: 'This browser is blocking storage, so nothing can be saved here.' })
  }
  if (snap.canSave) void sync()
}

const save = (events: LogEvent[]) => {
  events.forEach((e) => waiting.add(e.id))
  return write(events, 'here').catch(() => publish({ error: 'Saving failed. Export a backup from Settings before you close the page.' }))
}

/** Things a visitor can do without the password, because they're only remembered until the page closes. */
const VIEW_SETTINGS = ['pause', 'setupMode', 'splits']
const passing = (b: EventBody) =>
  b.type === 'attempt' || b.type === 'learned' || b.type === 'solve' || b.type === 'recognize' || b.type === 'session' ||
  (b.type === 'setting' && VIEW_SETTINGS.includes(b.key)) || (b.type === 'remove' && visit.some((e) => e.id === b.target))

let lastAt = 0
/** Returns the new events' ids, or none if it has to ask for the password first. */
export function add(...bodies: EventBody[]): string[] {
  if (!snap.canSave && !bodies.every(passing)) { edit(() => add(...bodies)); return [] }
  const made = bodies.map((b): LogEvent => {
    // Keep order even when several land in the same millisecond.
    lastAt = Math.max(Date.now(), lastAt + 1)
    return { ...b, id: crypto.randomUUID(), at: lastAt }
  })
  if (snap.canSave) { void save(made); sendSoon() } else visit.push(...made)
  const events = [...snap.events, ...made]
  const ids = made.map((e) => e.id)
  if (made.some((e) => e.type === 'remove')) { show(events); return ids }
  const progress = { ...snap.progress }
  made.forEach((e) => apply(progress, e))
  publish({ events, progress, waiting: waiting.size })
  return ids
}

/** Take back events, as if they never happened. */
export const undo = (ids: readonly string[]) => { if (ids.length) add(...ids.map((target): EventBody => ({ type: 'remove', target }))) }

/** Forget every result for a case, so it's new again. Your choice of algorithm stays. */
export function resetCase(caseId: string) {
  const gone = new Set(snap.events.flatMap((e) => (e.type === 'remove' ? [e.target] : [])))
  undo(snap.events.filter((e) => (e.type === 'attempt' || e.type === 'known' || e.type === 'learned' || e.type === 'recognize') && e.caseId === caseId && !gone.has(e.id)).map((e) => e.id))
  dropRuns(`lesson/${caseId}/`)
}

export const set = (key: string, value: unknown) => add({ type: 'setting', key, value })
export const useSetting = <T,>(key: string, fallback: T): T => (useProgress().settings[key] as T | undefined) ?? fallback

export const openSettings = () => publish({ settingsOpen: true })
export const closeSettings = () => { publish({ settingsOpen: false }); sendNow() }

// Logging in

let answer: ((ok: boolean) => void) | null = null
export const askPassword = () => new Promise<boolean>((resolve) => { answer?.(false); answer = resolve; publish({ asking: true }) })
export const closePassword = (ok = false) => { const a = answer; answer = null; publish({ asking: false }); a?.(ok) }

/** Do something that changes saved data, asking for the password first if needed. */
export function edit(change: () => void) {
  if (snap.canSave) change()
  else void askPassword().then((ok) => { if (ok) change() })
}

/** Throws WrongPassword or Unreachable. */
export async function logIn(password: string): Promise<void> {
  const first = await pull(password, 0)
  localStorage.setItem(TOKEN_KEY, password)
  await take(first.events, first.next)
  // Anything done before logging in counts too, right up to this moment.
  const kept = visit
  visit = []
  void save(kept)
  publish({ canSave: true, error: null, offline: false, waiting: waiting.size })
  void navigator.storage?.persist?.()
  void sync()
}

/** False when something hasn't reached the server yet, because logging out clears this browser's copy. */
export async function logOut(): Promise<boolean> {
  await sync()
  if (waiting.size) return false
  dropRuns()
  localStorage.removeItem(TOKEN_KEY)
  await forget()
  return true
}

async function forget() {
  publish({ canSave: false })
  if (waiting.size) return
  await wipe()
  cursor = 0
  show([])
}

// Sending and receiving. The database behind the server has a monthly allowance and
// sleeps when nobody asks it anything, so results go in batches and never on a timer.

async function take(incoming: readonly unknown[], next: number) {
  const have = new Set(snap.events.map((e) => e.id))
  const fresh = incoming.filter(isLogEvent).filter((e) => !have.has(e.id) && have.add(e.id))
  await write(fresh, 'server', next)
  cursor = next
  if (fresh.length) show(inOrder([...snap.events, ...fresh]))
}

const unsent = () => snap.events.filter((e) => waiting.has(e.id))
const sent = async (batch: readonly LogEvent[]) => {
  batch.forEach((e) => waiting.delete(e.id))
  await markSent(batch.map((e) => e.id))
  publish({ waiting: waiting.size })
}

async function send(token: string, batch: LogEvent[]): Promise<void> {
  if (!batch.length) return
  try {
    await push(token, batch)
  } catch (e) {
    if (!(e instanceof Refused)) throw e
    // One bad event, perhaps from an edited backup, mustn't hold up the rest.
    if (batch.length > 1) {
      const half = batch.length >> 1
      await send(token, batch.slice(0, half))
      return send(token, batch.slice(half))
    }
    console.warn('The server refused an event', batch[0])
  }
  await sent(batch)
}

let running: Promise<void> | null = null
let lastSync = 0
export function sync(): Promise<void> {
  return (running ??= (async () => {
    clearTimeout(soon)
    const token = getToken()
    if (!token) return
    try {
      for (let more = true; more;) {
        const page = await pull(token, cursor)
        await take(page.events, page.next)
        more = page.more
      }
      for (let batch = unsent(); batch.length; batch = unsent()) await send(token, batch.slice(0, 400))
      lastSync = Date.now()
      publish({ offline: false })
    } catch (e) {
      if (e instanceof WrongPassword) {
        localStorage.removeItem(TOKEN_KEY)
        publish({ canSave: false, error: 'The lifefolders password has changed. Log in again to keep saving.' })
      } else publish({ offline: true })
      if (!(e instanceof WrongPassword) && !(e instanceof Unreachable)) console.error(e)
    }
  })().finally(() => { running = null }))
}

let soon: ReturnType<typeof setTimeout> | undefined
/** Once you've been idle a while. Each new result starts the wait again. */
const sendSoon = () => { clearTimeout(soon); soon = setTimeout(() => void sync(), 90_000) }
/** At a natural break, such as finishing a run. */
export const sendNow = () => { if (snap.canSave && waiting.size) void sync() }

export function watch() {
  addEventListener('online', () => void sync())
  document.addEventListener('visibilitychange', () => {
    const token = getToken()
    if (!token) return
    if (document.visibilityState === 'visible') { if (waiting.size || Date.now() - lastSync > 600_000) void sync(); return }
    // The page may be closing. Browsers cap this at 64 KB, and the rest goes next time.
    const batch = unsent().slice(0, 150)
    if (batch.length) push(token, batch, true).then(() => sent(batch), () => {})
  })
  addEventListener('storage', (e) => {
    if (e.key !== TOKEN_KEY) return
    // Logged in or out of either app in another tab.
    if (!e.newValue) void forget()
    else if (!snap.canSave) { publish({ canSave: true }); void sync() }
  })
}

// Backups

/** Bring in events from a backup. Returns how many were new. */
export async function merge(incoming: readonly unknown[]): Promise<number> {
  const have = new Set(snap.events.map((e) => e.id))
  const fresh = incoming.filter(isLogEvent).filter((e) => !have.has(e.id) && have.add(e.id))
  if (!fresh.length) return 0
  await save(fresh)
  show(inOrder([...snap.events, ...fresh]))
  sendNow()
  return fresh.length
}

export function exportFile() {
  const text = JSON.stringify({ app: 'learncubing', version: 1, savedAt: new Date().toISOString(), events: snap.events })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  a.download = `learncubing-${new Date().toLocaleDateString('en-CA')}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  if (snap.canSave) set('lastBackup', Date.now())
}

export async function importFile(file: File): Promise<number> {
  const data = JSON.parse(await file.text()) as { app?: string; events?: unknown[] }
  if (data.app !== 'learncubing' || !Array.isArray(data.events)) throw new Error("That file isn't a Learn Cubing backup.")
  return merge(data.events)
}
