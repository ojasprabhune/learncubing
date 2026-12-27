import { useSyncExternalStore } from 'react'

const subscribe = (f: () => void) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }
const read = () => location.hash.slice(2)

/** Hash routes, because GitHub Pages can't redirect unknown paths to the app. */
export function useRoute(): string[] {
  return useSyncExternalStore(subscribe, read).split('/').filter(Boolean)
}
export const go = (path: string) => { location.hash = '/' + path }
