import { test } from '@playwright/test'
import { hasFfmpeg, videoPath } from '../vision/video.ts'
import { blockedCamera, flags, followsOnCamera } from './camera.shared.ts'
import { scripts } from './camera.scripts.ts'

test.skip(!hasFfmpeg(), 'needs ffmpeg to make the made-up webcam recording')
test.setTimeout(150_000)
test.describe.configure({ retries: 2 })
test.use({ launchOptions: { args: flags(videoPath(scripts().clean)) }, permissions: ['camera'] })

test('follows the first turns of a setup, and the cube on screen keeps up', ({ page }) => followsOnCamera(page, 'clean'))

test('when the camera is blocked it says so, and Auto still works', ({ page }) => blockedCamera(page))
