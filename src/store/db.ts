import { isLogEvent, type LogEvent } from './events.ts'

// Shares an origin with lifefolders, so names are prefixed.
const NAME = 'learncubing'
const STORE = 'events'

let opening: Promise<IDBDatabase> | null = null
const open = () =>
  (opening ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(NAME, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' })
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  }))

export async function readAll(): Promise<LogEvent[]> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const r = db.transaction(STORE).objectStore(STORE).getAll()
    r.onsuccess = () => resolve((r.result as unknown[]).filter(isLogEvent).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)))
    r.onerror = () => reject(r.error)
  })
}

export async function write(events: readonly LogEvent[]): Promise<void> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, 'readwrite')
    for (const e of events) t.objectStore(STORE).put(e)
    t.oncomplete = () => resolve()
    t.onerror = () => reject(t.error)
    t.onabort = () => reject(t.error)
  })
}
