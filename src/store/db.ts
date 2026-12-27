import { isLogEvent, type LogEvent } from './events.ts'

// Shares an origin with lifefolders, so names are prefixed.
const NAME = 'learncubing'
const EVENTS = 'events'
/** Ids the server hasn't confirmed yet. */
const WAITING = 'waiting'
const META = 'meta'

const settle = (t: IDBTransaction) => new Promise<void>((resolve, reject) => {
  t.oncomplete = () => resolve()
  t.onerror = () => reject(t.error)
  t.onabort = () => reject(t.error)
})
const result = <T,>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  r.onsuccess = () => resolve(r.result)
  r.onerror = () => reject(r.error)
})

let opening: Promise<IDBDatabase> | null = null
const open = () =>
  (opening ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(NAME, 2)
    r.onupgradeneeded = (e) => {
      const db = r.result
      if (e.oldVersion < 1) db.createObjectStore(EVENTS, { keyPath: 'id' })
      const waiting = db.createObjectStore(WAITING)
      db.createObjectStore(META)
      // Version 1 only ever saved here, so all of it still has to be sent.
      if (e.oldVersion === 1) {
        r.transaction!.objectStore(EVENTS).openKeyCursor().onsuccess = (ev) => {
          const c = (ev.target as IDBRequest<IDBCursor | null>).result
          if (c) { waiting.put(1, c.primaryKey); c.continue() }
        }
      }
    }
    r.onsuccess = () => {
      // Another tab with a newer version of the app needs to upgrade.
      r.result.onversionchange = () => { r.result.close(); opening = null }
      resolve(r.result)
    }
    r.onerror = () => reject(r.error)
  }))

export async function readAll(): Promise<{ events: LogEvent[]; waiting: string[]; cursor: number }> {
  const t = (await open()).transaction([EVENTS, WAITING, META])
  const [events, waiting, cursor] = await Promise.all([
    result(t.objectStore(EVENTS).getAll() as IDBRequest<unknown[]>), result(t.objectStore(WAITING).getAllKeys()), result(t.objectStore(META).get('cursor') as IDBRequest<number | undefined>),
  ])
  return { events: events.filter(isLogEvent).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)), waiting: waiting as string[], cursor: cursor ?? 0 }
}

/** Save events. Ones made here are marked to be sent in the same step, so neither can happen without the other. */
export async function write(events: readonly LogEvent[], from: 'here' | 'server', cursor?: number): Promise<void> {
  const t = (await open()).transaction([EVENTS, WAITING, META], 'readwrite')
  for (const e of events) {
    t.objectStore(EVENTS).put(e)
    if (from === 'here') t.objectStore(WAITING).put(1, e.id)
  }
  if (cursor !== undefined) t.objectStore(META).put(cursor, 'cursor')
  return settle(t)
}

export async function markSent(ids: readonly string[]): Promise<void> {
  const t = (await open()).transaction(WAITING, 'readwrite')
  for (const id of ids) t.objectStore(WAITING).delete(id)
  return settle(t)
}

export async function wipe(): Promise<void> {
  const t = (await open()).transaction([EVENTS, WAITING, META], 'readwrite')
  for (const s of [EVENTS, WAITING, META]) t.objectStore(s).clear()
  return settle(t)
}
