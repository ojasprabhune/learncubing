import { useMemo } from 'react'
import { invertMove } from '../cube/alg.ts'
import { NORMAL_HOLD, homePose, lensFor, project } from '../vision/pose.ts'
import type { CameraView } from './useCamera.ts'

const HOLD_TEXT = ['Yellow up, blue toward the camera.', 'White up, green toward the camera.', 'Yellow up, orange toward the camera.', 'Yellow up, red toward the camera.']

/** Where the cube should sit: the box its corners make when held the usual way. */
function outline() {
  const lens = lensFor(640, 360)
  const pose = homePose(lens, NORMAL_HOLD)
  const xs: number[] = [], ys: number[] = []
  for (const x of [-1.5, 1.5]) for (const y of [-1.5, 1.5]) for (const z of [-1.5, 1.5]) { const [px, py] = project(lens, pose, x, y, z); xs.push(px); ys.push(py) }
  const x = Math.min(...xs), y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

/** The camera while following a setup: a mirrored picture with an outline, and what it makes of it. */
export function CameraPanel({ cam, active, stuck, onSkip }: { cam: CameraView; active: boolean; stuck: boolean; onSkip: () => void }) {
  const box = useMemo(outline, [])
  const { status, lesson, report } = cam
  const wrong = report?.wrong.at(-1)
  const text =
    status === 'blocked' ? cam.problem
    : status === 'starting' ? 'Starting the camera.'
    : status === 'learning' ? (lesson ? `${lesson.step + 1} of 4. ${HOLD_TEXT[Math.min(3, lesson.step)]} Hold the solved cube still.` : 'Hold the solved cube so the outline fits it. Yellow up, blue toward the camera.')
    : !active ? null
    : wrong ? `That turn was wrong. Undo it with ${invertMove(wrong)}.`
    : !report?.seen ? 'Looking for your cube. Hold it inside the outline.'
    : 'Following. Make the turn on the arrow.'
  return (
    <section className={`cell cam${active || status === 'learning' || status === 'blocked' ? '' : ' away'}`} aria-label="Camera">
      <div className="view">
        <video ref={cam.video} aria-hidden="true" />
        <svg viewBox="0 0 640 360" aria-hidden="true"><rect className={wrong ? 'bad' : report?.seen || status === 'learning' ? 'on' : ''} x={box.x} y={box.y} width={box.w} height={box.h} rx={6} /></svg>
      </div>
      {status === 'learning' && lesson && <i className="meter" style={{ width: `${((lesson.step + lesson.progress) / 4) * 100}%` }} />}
      {text && <p className={status === 'blocked' || wrong ? 'bad' : 'dim'} role="status">{text}</p>}
      {status === 'learning' && lesson?.alike && <p className="dim">Two colors look alike in this light. A brighter room helps.</p>}
      <p className="row tight">
        {status === 'following' && active && stuck && <button className="link" onClick={onSkip}>I did that turn</button>}
        {(status === 'following' || status === 'learning') && <button className="link" onClick={cam.relearn}>Learn colors again</button>}
      </p>
      {status !== 'blocked' && <p className="dim">The video stays on this computer.</p>}
    </section>
  )
}
