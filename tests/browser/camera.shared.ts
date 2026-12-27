// The camera option end to end: Chrome is given a made-up webcam recording of someone
// holding a solved cube four ways, then following a setup, and the real app does the rest.
import { expect, type Page } from '@playwright/test'
import { calibrate } from '../vision/person.ts'
import { scripts } from './camera.scripts.ts'

const SOLVED = /^(.)\1{8}(.)\2{8}(.)\3{8}(.)\4{8}(.)\5{8}(.)\6{8}$/
const stickers = (page: Page) => page.evaluate(() => { try { return (window as unknown as { cube: { readStickers(): string[] } }).cube.readStickers().join('') } catch { return 'turning' } })

/** Every message the camera panel ever showed, so a short flash can't be missed. */
const record = (page: Page) => page.addInitScript(() => {
  const seen = new Set<string>()
  ;(window as unknown as { said: Set<string> }).said = seen
  new MutationObserver(() => document.querySelectorAll('.cam [role=status]').forEach((e) => seen.add(e.textContent ?? ''))).observe(document, { subtree: true, childList: true, characterData: true })
})
const said = (page: Page) => page.evaluate(() => [...(window as unknown as { said: Set<string> }).said])

export const flags = (file: string) => ['--use-angle=metal', '--enable-gpu', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${file}`]


/** The colors this made-up cube has in this made-up light, as the app keeps them after learning. */
const learnedPalette = () => JSON.stringify(calibrate(8, 0.3).palette)

export async function followsOnCamera(page: Page, name: 'clean' | 'slip') {
  const script = scripts()[name]
  await record(page)
  const palette = learnedPalette()
  await page.addInitScript((p) => localStorage.setItem('learncubing-camera', p), palette)
  await page.goto('./#/practice/pll-y')
  await page.getByRole('button', { name: 'Camera' }).click()
  await expect(page.locator('.cam video')).toBeVisible()
  if (name === 'clean') {
    // The cube on screen makes each turn the camera sees: it has to pass through at least four positions.
    const positions = new Set<string>()
    await expect.poll(async () => { positions.add(await stickers(page)); return positions.size }, { timeout: 100_000, intervals: [100] }).toBeGreaterThanOrEqual(4)
    expect((await said(page)).filter((t) => /wrong/.test(t))).toEqual([])
  } else {
    const undo = `That turn was wrong. Undo it with ${script.moves[script.slipAt!]}.`
    await expect.poll(async () => (await said(page)).includes(undo), { timeout: 100_000 }).toBe(true)
    // The turn before it was followed, and once it's undone the app carries on from there.
    await expect(page.getByRole('button', { name: 'Restart' })).toBeVisible()
    await expect(page.locator('.cam')).toContainText('Following', { timeout: 60_000 })
    await expect(page.locator('.cam')).not.toContainText('That turn was wrong', { timeout: 60_000 })
  }
  // The video stays in the browser: nothing is requested from anywhere but this site (and its font kit).
  const outside = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).filter((n) => !n.startsWith(location.origin) && !n.includes('typekit.net')))
  expect(outside).toEqual([])
}

export async function learnsColors(page: Page) {
  await page.goto('./#/practice/pll-y')
  await page.getByRole('button', { name: 'Camera' }).click()
  await expect(page.locator('.cam video')).toBeVisible()
  await expect(page.locator('.cam')).toContainText('1 of 4')
  await expect(page.locator('.cam')).toContainText('4 of 4', { timeout: 60_000 })
  await expect(page.locator('.cam')).toContainText(/Following|Looking for your cube/, { timeout: 60_000 })
  // Only numbers are kept: six colors, no pictures.
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('learncubing-camera') ?? 'null'))
  expect(kept).toHaveLength(6)
}

export async function blockedCamera(page: Page) {
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')) })
  await page.goto('./#/practice/pll-y')
  await page.getByRole('button', { name: 'Camera' }).click()
  await expect(page.locator('.cam')).toContainText("didn't allow the camera", { timeout: 20_000 })
  await page.getByRole('button', { name: 'Auto' }).click()
  await expect(page.locator('.cam')).toHaveCount(0)
  await expect.poll(() => stickers(page), { timeout: 20_000 }).not.toMatch(SOLVED)
}
