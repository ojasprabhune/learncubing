// The lifefolders backend. It checks the password on every request, so nothing
// in this file is what keeps the data safe.
import type { LogEvent } from './events.ts'

const API = import.meta.env.VITE_API_URL ?? 'https://lifefolders-api.onrender.com'
const PATH = `${API}/api/cubing/events`
/** Same address and same key as lifefolders, so logging in to one logs in to both. */
export const TOKEN_KEY = 'life_token'

export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY) } catch { return null } }

export class WrongPassword extends Error {}
export class Refused extends Error {}
export class Unreachable extends Error {}

async function call<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  // Headers can't carry anything else, so it can't be right.
  if (!/^[\x20-\x7e]+$/.test(token)) throw new WrongPassword()
  let r: Response
  try {
    // Long enough for a sleeping server to wake up, but not forever.
    r = await fetch(PATH + path, { signal: init.keepalive ? undefined : AbortSignal.timeout(90_000), ...init, headers: { Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) } })
  } catch {
    throw new Unreachable()
  }
  if (r.status === 401) throw new WrongPassword()
  if (r.status === 400 || r.status === 413 || r.status === 422) throw new Refused(await r.text())
  if (!r.ok) throw new Unreachable()
  return r.json() as Promise<T>
}

export const pull = (token: string, after: number) => call<{ events: unknown[]; next: number; more: boolean }>(token, `?after=${after}`)
/** `leaving` lets the request finish after the page has closed. */
export const push = (token: string, events: readonly LogEvent[], leaving = false) =>
  call<{ added: number }>(token, '', { method: 'POST', body: JSON.stringify({ events }), keepalive: leaving })
