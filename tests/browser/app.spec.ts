// The app used the way a person would use it, in real Chrome.
import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { FakeServer, loggedIn } from './server.ts'

const nav = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true }).click()
const heading = (page: Page, name: string) => expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible()

/** Which color letter shows at each spot on the drawn cube. */
const stickers = (page: Page) => page.evaluate(() => {
  // Halfway through a turn, stickers aren't in any place yet.
  try { return (window as unknown as { cube: { readStickers(): string[] } }).cube.readStickers().join('') } catch { return 'turning' }
})
const SOLVED = /^(.)\1{8}(.)\2{8}(.)\3{8}(.)\4{8}(.)\5{8}(.)\6{8}$/

let errors: string[] = []
test.beforeEach(({ page }) => {
  errors = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(String(e)))
})
test.afterEach(() => expect(errors).toEqual([]))

async function begin(page: Page, know: string[]) {
  await new FakeServer().attach(page)
  await loggedIn(page)
  await page.goto('./')
  await heading(page, 'What do you know?')
  for (const name of know) await page.getByRole('button', { name, exact: true }).click()
  await page.getByRole('button', { name: 'Begin' }).click()
  await heading(page, 'Today')
}

/** One whole problem in letters mode, with keys. */
async function solveOne(page: Page, key: '1' | '2' | '3') {
  await page.getByRole('button', { name: /Setup done/ }).waitFor()
  await expect(page.locator('.moves.big li').first()).toBeVisible()
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: /^Solve/ }).waitFor()
  await expect(page.getByRole('heading', { name: 'Solution' })).toHaveCount(0)
  await page.keyboard.press('Space')
  await page.waitForTimeout(60)
  await page.keyboard.press('Space')
  await page.getByRole('heading', { name: 'Solution' }).waitFor()
  const cases = await page.locator('.steps > li').count()
  for (let i = 0; i < cases; i++) await page.keyboard.press(key)
  return cases
}

test('checklist, lesson, 12 problems, reload, export, import', async ({ page, browser }) => {
  await begin(page, ['T perm', 'Ua perm', 'OLL 27', 'OLL 45'])
  await page.getByRole('link', { name: /Learn$/ }).filter({ hasText: 'perm' }).click()
  await page.getByRole('link', { name: 'Start 12 problems' }).waitFor()
  const name = (await page.getByRole('heading', { level: 1 }).textContent())!
  await page.getByRole('link', { name: 'Start 12 problems' }).click()
  await page.getByRole('button', { name: 'Letters' }).click()
  const counts: number[] = []
  for (let i = 1; i <= 12; i++) {
    await expect(page.locator('.count')).toContainText(`/ 12`)
    await expect(page.locator('.count .digits')).toHaveAttribute('aria-label', String(i))
    counts.push(await solveOne(page, i === 3 ? '3' : '1'))
  }
  expect(counts.slice(0, 9)).toEqual(Array(9).fill(1))
  // Chains are only OLL then PLL here: no F2L case was marked as known, and nothing unlearned may appear.
  expect(counts.slice(9)).toEqual([2, 2, 2])
  await expect(page.getByText('11 of 12 clean')).toBeVisible()
  await expect(page.getByText(`${name} is in your reviews now.`)).toBeVisible()

  const row = () => page.getByRole('row').filter({ has: page.getByRole('link', { name, exact: true }) })
  await nav(page, 'Cases')
  await expect(row()).toContainText('Tomorrow')
  await page.reload()
  await expect(row()).toContainText('Tomorrow')
  const before = await page.locator('table').innerText()

  await nav(page, 'Today')
  await expect(page.locator('.line.done').filter({ hasText: name })).toContainText('Learned today')
  await expect(page.getByRole('link', { name: /Learn$/ })).toHaveCount(1)

  await nav(page, 'Settings')
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export' }).click()])
  expect(file.suggestedFilename()).toMatch(/^learncubing-\d{4}-\d\d-\d\d\.json$/)
  const path = (await file.path())!
  expect(JSON.parse(await readFile(path, 'utf8')).events.length).toBeGreaterThan(20)

  const other = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  await new FakeServer().attach(other)
  await loggedIn(other)
  await other.goto(new URL('./#/settings', page.url()).href)
  await other.locator('input[type=file]').setInputFiles(path)
  await expect(other.locator('p[role=status]')).toContainText(/Added \d+ saved things/)
  await other.locator('input[type=file]').setInputFiles(path)
  await expect(other.locator('p[role=status]')).toContainText('already here')
  await other.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('nope') })
  await expect(other.locator('p[role=status]')).toContainText("isn't a Learn Cubing backup")
  await nav(other, 'Cases')
  expect(await other.locator('table').innerText()).toBe(before)
  await other.context().close()
})

test('auto-play turns the cube to the case, and the shown solution solves it', async ({ page }) => {
  await begin(page, ['T perm'])
  await page.goto('./#/practice/pll-y')
  expect(await stickers(page)).toMatch(SOLVED)
  const t0 = Date.now()
  const solve = page.getByRole('button', { name: /^Solve/ })
  await solve.waitFor({ timeout: 30_000 })
  const count = await page.locator('.moves.big li').count()
  // 0.4 s wait plus about 0.22 s of turning, and 1 s more before the first.
  const each = (Date.now() - t0 - 1000) / count
  expect(each).toBeGreaterThan(400)
  expect(each).toBeLessThan(850)
  expect(await stickers(page)).not.toMatch(SOLVED)
  await page.keyboard.press('a')
  await page.getByRole('button', { name: 'Watch' }).click()
  await expect.poll(() => stickers(page), { timeout: 40_000 }).toMatch(SOLVED)
})

test('pause, step with arrows, restart', async ({ page }) => {
  await begin(page, [])
  await page.goto('./#/practice/pll-t')
  const at = () => page.locator('.moves.big .past').count()
  await expect.poll(at).toBeGreaterThan(1)
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  await page.waitForTimeout(400)
  const paused = await at()
  await page.waitForTimeout(900)
  expect(await at()).toBe(paused)
  await page.keyboard.press('ArrowRight')
  await expect.poll(at).toBe(paused + 1)
  await page.waitForTimeout(100)
  await page.keyboard.press('ArrowLeft')
  await expect.poll(at).toBe(paused)
  await page.getByRole('button', { name: 'Restart' }).click()
  await expect.poll(at).toBe(0)
  expect(await stickers(page)).toMatch(SOLVED)
})

test('swapping an algorithm checks it first, then uses it', async ({ page }) => {
  await begin(page, ['T perm'])
  await page.goto('./#/case/pll-y')
  const box = page.getByLabel('Paste your own')
  await box.fill("R U R' U'")
  await expect(page.locator('form [role=status]')).toHaveClass('bad')
  await expect(page.getByRole('button', { name: 'Use it' })).toBeDisabled()
  const own = "F R' F R2 U' R' U' R U R' F' R U R' U' F'"
  await box.fill(own)
  await expect(page.getByRole('status')).toHaveText('Checked. It solves this case.')
  await page.getByRole('button', { name: 'Use it' }).click()
  await page.reload()
  await expect(page.locator('.moves.big li').first()).toHaveText('F')
  await page.goto('./#/practice/pll-y')
  await page.getByRole('button', { name: 'Letters' }).click()
  await solveOne(page, '1')
})

test('timer: hold, solve, stop, penalties, delete, splits', async ({ page }) => {
  await begin(page, [])
  await nav(page, 'Timer')
  await expect(page.locator('.scramble .moves li').nth(14)).toBeVisible()
  const first = await page.locator('.scramble .moves').innerText()
  // A quick tap must not start it.
  await page.keyboard.press('Space')
  await expect(page.locator('.timer.idle')).toBeVisible()
  const hold = async () => { await page.keyboard.down('Space'); await expect(page.locator('.timer.armed')).toBeVisible(); await page.keyboard.up('Space'); await expect(page.locator('.timer.running')).toBeVisible() }
  await hold()
  await page.waitForTimeout(700)
  await page.keyboard.press('Space')
  const shown = page.locator('.huge .digits')
  const t = Number(await shown.getAttribute('aria-label'))
  expect(t).toBeGreaterThan(0.6)
  expect(t).toBeLessThan(1.2)
  await expect.poll(() => page.locator('.scramble .moves').innerText()).not.toBe(first)
  await page.getByRole('button', { name: '+2' }).click()
  expect(await shown.getAttribute('aria-label')).toBe(`${(t + 2).toFixed(2)}+`)
  await page.getByRole('button', { name: 'DNF' }).click()
  await expect(shown).toHaveAttribute('aria-label', 'DNF')
  await page.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByLabel('Recent solves')).toHaveCount(0)

  await page.getByRole('button', { name: 'Splits' }).click()
  await hold()
  for (const part of ['Cross', 'F2L', 'OLL']) { await expect(page.locator('.big-label')).toHaveText(part); await page.waitForTimeout(120); await page.keyboard.press('Space') }
  await expect(page.locator('.big-label')).toHaveText('PLL')
  await page.waitForTimeout(120)
  await page.keyboard.press('Space')
  await expect(page.locator('.split li')).toHaveCount(4)
})

test('the cube shows the case however fast you press space', async ({ page }) => {
  await begin(page, ['T perm'])
  await page.goto('./#/practice/pll-t')
  await page.getByRole('button', { name: 'Letters' }).click()
  // Press the moment the button exists, from inside the page, with no delay at all.
  await page.evaluate(() => {
    const w = window as unknown as { cube: { readStickers(): string[] }; seen: string[] }
    w.seen = []
    const press = (type: string) => dispatchEvent(new KeyboardEvent(type, { key: ' ' }))
    const check = () => {
      const text = document.querySelector('.act')?.textContent ?? ''
      if (!text.startsWith('Setup done') || !document.querySelector('.moves.big li')) return
      press('keydown'); press('keyup')
      setTimeout(() => {
        w.seen.push(w.cube.readStickers().join(''))
        press('keydown'); press('keyup')
        setTimeout(() => { press('keydown'); press('keyup'); setTimeout(() => dispatchEvent(new KeyboardEvent('keydown', { key: '1' })), 30) }, 30)
      }, 50)
    }
    new MutationObserver(check).observe(document.body, { subtree: true, childList: true, characterData: true })
    check()
  })
  await expect.poll(() => page.evaluate(() => (window as unknown as { seen: string[] }).seen.length), { timeout: 15_000 }).toBeGreaterThanOrEqual(8)
  for (const s of await page.evaluate(() => (window as unknown as { seen: string[] }).seen)) expect(s).not.toMatch(SOLVED)
})
