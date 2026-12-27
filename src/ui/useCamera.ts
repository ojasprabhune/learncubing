import { useCallback, useEffect, useRef, useState } from 'react'
import type { Move } from '../cube/cube.ts'
import { Camera, describeError } from '../vision/camera.ts'
import type { Palette } from '../vision/colors.ts'
import type { Lesson } from '../vision/learn.ts'
import type { Report } from '../vision/tracker.ts'
import type { FromWorker, ToWorker } from '../vision/worker.ts'

export type CameraStatus = 'off' | 'starting' | 'blocked' | 'learning' | 'following'

export interface CameraView {
  status: CameraStatus
  /** Why it can't be used, when blocked. */
  problem: string | null
  lesson: Lesson | null
  report: Report | null
  video: (el: HTMLVideoElement | null) => void
  /** Learn the colors again, for new light. */
  relearn: () => void
}

const KEY = 'learncubing-camera'
const FPS = 30

/** What this cube looks like in this light. Only numbers; no pictures are ever kept. */
const saved = (): Palette | null => {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return Array.isArray(p) && p.length === 6 ? (p as Palette) : null
  } catch { return null }
}

/**
 * Runs the camera and the tracker. `moves` is the setup being followed, or null when
 * nothing needs following (pictures are then not looked at at all). `again` changes
 * when the setup starts over or the person says a turn was made; `done` is how many
 * turns are made by then.
 */
export function useCamera(on: boolean, moves: readonly Move[] | null, again: number, done: number): CameraView {
  const [status, setStatus] = useState<CameraStatus>('off')
  const [problem, setProblem] = useState<string | null>(null)
  const [lesson, setLesson] = useState<Lesson | null>(null)
  const [report, setReport] = useState<Report | null>(null)
  const element = useRef<HTMLVideoElement | null>(null)
  const [ready, setReady] = useState(0)
  const worker = useRef<Worker | null>(null)
  const palette = useRef<Palette | null>(null)
  const watching = useRef<readonly Move[] | null>(null)
  watching.current = moves
  const doneNow = useRef(0)
  doneNow.current = done

  const send = (m: ToWorker, transfer: Transferable[] = []) => worker.current?.postMessage(m, transfer)
  const follow = useCallback(() => {
    if (palette.current && watching.current) { setReport(null); send({ kind: 'follow', moves: [...watching.current], palette: palette.current, from: doneNow.current }) }
  }, [])

  const video = useCallback((el: HTMLVideoElement | null) => { element.current = el; setReady((n) => n + 1) }, [])

  useEffect(() => {
    if (!on || !element.current || !Camera.available) { if (on && !Camera.available) { setStatus('blocked'); setProblem('This browser has no camera access. Use Auto instead.') } return }
    let alive = true
    const camera = new Camera()
    const w = new Worker(new URL('../vision/worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    palette.current = saved()
    setStatus('starting'); setProblem(null)
    let busy = false
    let last = 0
    let stamp = ''
    w.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      busy = false
      if (!alive) return
      if (data.kind === 'lesson') {
        const key = `${data.lesson.step}/${Math.floor(data.lesson.progress * 7)}/${data.lesson.seen}/${!!data.palette}`
        if (key !== stamp) { stamp = key; setLesson(data.lesson) }
        if (data.palette && !palette.current) {
          palette.current = data.palette
          try { localStorage.setItem(KEY, JSON.stringify(data.palette)) } catch { /* nowhere to keep it; it'll be learned again next time */ }
          setLesson(null)
          setStatus('following')
          follow()
        }
      } else if (data.kind === 'report') {
        const r = data.report
        const key = `${r.done}/${r.partway}/${r.wrong.join()}/${r.seen}/${Math.round(r.fit * 4)}`
        if (key !== stamp) { stamp = key; setReport(r) }
      }
    }
    w.onerror = () => { if (alive) { setStatus('blocked'); setProblem("The camera tracker couldn't start. Use Auto instead.") } }
    camera.start(element.current).then(() => {
      if (!alive) { camera.stop(); return }
      if (palette.current) { setStatus('following'); follow() } else { setStatus('learning'); send({ kind: 'learn' }) }
      const tick = (now: number) => {
        if (!alive) return
        id = requestAnimationFrame(tick)
        // Only look while there's something to follow or learn, one picture at a time.
        const looking = palette.current ? watching.current : true
        if (busy || !looking || now - last < 1000 / FPS) return
        const pixels = camera.grab()
        if (!pixels) return
        last = now
        busy = true
        w.postMessage({ kind: 'frame', pixels, width: 640, height: 360 } satisfies ToWorker, [pixels.buffer])
      }
      let id = requestAnimationFrame(tick)
      cleanup = () => cancelAnimationFrame(id)
    }, (e) => { if (alive) { setStatus('blocked'); setProblem(describeError(e)) } })
    let cleanup = () => {}
    return () => { alive = false; cleanup(); camera.stop(); w.terminate(); worker.current = null; setStatus('off'); setReport(null); setLesson(null) }
  }, [on, ready, follow])

  // A new setup, or the same one started over.
  useEffect(() => { if (status === 'following') follow() }, [moves, again, status, follow])

  const relearn = useCallback(() => {
    try { localStorage.removeItem(KEY) } catch { /* nothing to clear */ }
    palette.current = null
    setReport(null)
    setStatus('learning')
    send({ kind: 'learn' })
  }, [])

  return { status, problem, lesson, report, video, relearn }
}
