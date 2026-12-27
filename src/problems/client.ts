import type { Move } from '../cube/cube.ts'
import type { Problem, ProblemSpec } from './problem.ts'
import type { Reply, Request } from './worker.ts'

let worker: Worker | null = null
let count = 0
const waiting = new Map<number, { resolve: (r: Reply) => void; reject: (e: Error) => void }>()

function ask(body: { kind: 'problem'; spec: ProblemSpec } | { kind: 'scramble' } | { kind: 'warm' }): Promise<Reply> {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      const w = waiting.get(data.id)
      waiting.delete(data.id)
      if (data.error) w?.reject(new Error(data.error))
      else w?.resolve(data)
    }
    worker.onerror = (e) => { waiting.forEach((w) => w.reject(new Error(e.message))); waiting.clear() }
  }
  const id = ++count
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    worker!.postMessage({ id, ...body } as Request)
  })
}

const ready = new Map<string, Promise<Problem>>()
const keyOf = (s: ProblemSpec) => s.seed + JSON.stringify(s.parts)

/** Build a problem. Asking again for the same one is free, so call it early to get ahead. */
export function getProblem(spec: ProblemSpec): Promise<Problem> {
  const k = keyOf(spec)
  let p = ready.get(k)
  if (!p) {
    p = ask({ kind: 'problem', spec }).then((r) => r.problem!)
    p.catch(() => ready.delete(k))
    ready.set(k, p)
    if (ready.size > 60) ready.delete(ready.keys().next().value!)
  }
  return p
}

export const getScramble = (): Promise<Move[]> => ask({ kind: 'scramble' }).then((r) => r.scramble!)
export const warmUp = () => ask({ kind: 'warm' }).then(() => {})
