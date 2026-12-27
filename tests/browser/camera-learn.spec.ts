import { test } from '@playwright/test'
import { hasFfmpeg, videoPath } from '../vision/video.ts'
import { flags, learnsColors } from './camera.shared.ts'
import { scripts } from './camera.scripts.ts'

test.skip(!hasFfmpeg(), 'needs ffmpeg to make the made-up webcam recording')
test.setTimeout(120_000)
test.describe.configure({ retries: 2 })
test.use({ launchOptions: { args: flags(videoPath(scripts().learn)) }, permissions: ['camera'] })

test('learns the colors from four holds of a solved cube', ({ page }) => learnsColors(page))
