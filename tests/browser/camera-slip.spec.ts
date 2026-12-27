import { test } from '@playwright/test'
import { hasFfmpeg, videoPath } from '../vision/video.ts'
import { flags, followsOnCamera } from './camera.shared.ts'
import { scripts } from './camera.scripts.ts'

test.skip(!hasFfmpeg(), 'needs ffmpeg to make the made-up webcam recording')
test.setTimeout(150_000)
test.describe.configure({ retries: 2 })
test.use({ launchOptions: { args: flags(videoPath(scripts().slip)) }, permissions: ['camera'] })

test('a wrong turn flashes, shows the undo, and the setup still finishes', ({ page }) => followsOnCamera(page, 'slip'))
