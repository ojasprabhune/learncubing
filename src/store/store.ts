import { useSyncExternalStore } from 'react'
import { apply, emptyProgress, replay, type Progress } from '../course/progress.ts'
import { readAll, write } from './db.ts'
import { isLogEvent, type EventBody, type LogEvent } from './events.ts'

interface Snapshot { ready: boolean; events: LogEvent[]; progress: Progress; error: string | null }

let snap: Snapshot = { ready: false, events: [], progress: emptyProgress(), error: null }
const listeners = new Set<() => void>()
const added = new Set<(e: LogEvent[]) => void>()
const publish = (next: Partial<Snapshot>) => {
  snap = { ...snap, ...next }
  listeners.forEach((f) => f())
}

export const getSnapshot = () => snap
export const useStore = () => useSyncExternalStore((f) => (listeners.add(f), () => listeners.delete(f)), getSnapshot)
export const useProgress = () => useStore().progress
/** Called with every batch of new events made on this device. */
export const onAdded = (f: (e: LogEvent[]) => void) => (added.add(f), () => void added.delete(f))

export async function load() {
  try {
    const events = await readAll()
    publish({ ready: true, events, progress: replay(events) })
    void navigator.storage?.persist?.()
  } catch {
    publish({ ready: true, error: 'This browser is blocking storage, so progress will be lost when you close the page.' })
  }
}

const save = (events: LogEvent[]) => write(events).catch(() => publish({ error: 'Saving failed. Export a backup from Settings before you close the page.' }))

let lastAt = 0
export function add(...bodies: EventBody[]): LogEvent[] {
  const made = bodies.map((b): LogEvent => {
    // Keep order even when several land in the same millisecond.
    lastAt = Math.max(Date.now(), lastAt + 1)
    return { ...b, id: crypto.randomUUID(), at: lastAt }
  })
  const events = [...snap.events, ...made]
  const again = made.some((e) => e.type === 'remove')
  if (again) publish({ events, progress: replay(events) })
  else {
    const progress = { ...snap.progress }
    made.forEach((e) => apply(progress, e))
    publish({ events, progress })
  }
  void save(made)
  added.forEach((f) => f(made))
  return made
}

export const set = (key: string, value: unknown) => add({ type: 'setting', key, value })
export const useSetting = <T,>(key: string, fallback: T): T => (useProgress().settings[key] as T | undefined) ?? fallback

/** Bring in events from a backup or another device. Returns how many were new. */
export async function merge(incoming: readonly unknown[]): Promise<number> {
  const have = new Set(snap.events.map((e) => e.id))
  const fresh = incoming.filter(isLogEvent).filter((e) => !have.has(e.id) && have.add(e.id))
  if (!fresh.length) return 0
  await save(fresh)
  const events = [...snap.events, ...fresh].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))
  publish({ events, progress: replay(events) })
  return fresh.length
}

export function exportFile() {
  const text = JSON.stringify({ app: 'learncubing', version: 1, savedAt: new Date().toISOString(), events: snap.events })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  a.download = `learncubing-${new Date().toLocaleDateString('en-CA')}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  set('lastBackup', Date.now())
}

export async function importFile(file: File): Promise<number> {
  const data = JSON.parse(await file.text()) as { app?: string; events?: unknown[] }
  if (data.app !== 'learncubing' || !Array.isArray(data.events)) throw new Error("That file isn't a Learn Cubing backup.")
  return merge(data.events)
}
