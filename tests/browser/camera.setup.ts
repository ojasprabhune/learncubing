// Builds the made-up webcam recordings before the browser tests start.
import { hasFfmpeg, makeVideo } from '../vision/video.ts'
import { scripts } from './camera.scripts.ts'

export default async function setup() {
  if (!hasFfmpeg()) return
  await Promise.all(Object.values(scripts()).map((s) => makeVideo(s)))
}
