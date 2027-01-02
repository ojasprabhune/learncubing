// The app used the way a person would use it, in real Chrome.
import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { ALL_CASES } from '../../src/data/index.ts'
import { parseAlg } from '../../src/cube/alg.ts'
import { applyMoves, faceAt, SOLVED as SOLVED_STATE } from '../../src/cube/cube.ts'
import { didDifferently } from '../../src/problems/differently.ts'
import { layOut } from '../../src/problems/problem.ts'
import { caseState, flashState, stickersFor } from '../../src/view/mask.ts'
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
  // The web font comes from elsewhere. If it doesn't load, that's the connection, not the app.
  page.on('console', (m) => { if (m.type() === 'error' && !/typekit/.test(m.location().url)) errors.push(m.text()) })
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
    // Naming the case is fine while it's the only one, but not once others are mixed in.
    if (i <= 5) await heading(page, name)
    if (i >= 10) await heading(page, 'Mixed')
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

  await page.getByRole('button', { name: 'Settings' }).click()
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
  await other.keyboard.press('Escape')
  await nav(other, 'Cases')
  expect(await other.locator('table').innerText()).toBe(before)
  await other.context().close()
})

test('auto-play turns the cube to the case, and the shown solution solves it', { tag: '@timing' }, async ({ page }) => {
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

test('pause, step with arrows, restart', { tag: '@timing' }, async ({ page }) => {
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
  await expect(page.locator('.chunks.big li').first()).toHaveText('F')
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
  await expect(page.getByLabel('Solves today')).toHaveCount(0)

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

test('recognizing: the clock starts with the case, misses come back in review', async ({ page }) => {
  await begin(page, ['T perm', 'Ua perm', 'Y perm', 'OLL 27', 'OLL 45'])
  await page.locator('.line.lead').filter({ hasText: 'Recognize' }).click()
  await heading(page, 'Recognize')
  await expect(page.locator('.count')).toContainText('/ 5')
  await page.keyboard.press('Space')
  const names: string[] = []
  for (let i = 0; i < 5; i++) {
    await expect(page.locator('.count .digits')).toHaveAttribute('aria-label', String(i + 1))
    // Nothing on screen may name the case yet.
    await heading(page, 'Recognize')
    await expect(page.locator('.answer')).toHaveCount(0)
    const drawn = await stickers(page)
    await page.waitForTimeout(120)
    await page.keyboard.press('Space')
    const name = (await page.getByRole('heading', { level: 1 }).textContent())!
    names.push(name)
    const c = ALL_CASES.find((x) => x.name === name)!
    // What was drawn has to be the case it says it was, from one of the 16 ways it can turn up.
    const ways = [0, 1, 2, 3].flatMap((top) => [0, 1, 2, 3].map((side) => {
      const state = flashState(c, { top, side })
      const only = stickersFor(c, state)
      return [...state].map((home, slot) => (!only || only.has(home) ? faceAt(state, slot) : 'muted')).join('')
    }))
    expect(ways, name).toContain(drawn)
    const ms = Number(await page.locator('.act .digits').getAttribute('aria-label'))
    expect(ms).toBeGreaterThan(0.1)
    expect(ms).toBeLessThan(1.5)
    await expect(page.locator('.answer .chunks')).toBeVisible()
    await page.keyboard.press(i === 2 ? '2' : '1')
  }
  expect(new Set(names).size).toBe(5)
  await expect(page.getByText('4 of 5 known')).toBeVisible()
  await nav(page, 'Today')
  await expect(page.locator('.line.done').filter({ hasText: 'Recognize' })).toContainText('Done for today')
  await expect(page.locator('.line').filter({ hasText: 'Review' })).toContainText('1 case due')
  await nav(page, 'Cases')
  await page.reload()
  await page.goto('./#/today')
  await expect(page.locator('.line').filter({ hasText: 'Review' })).toContainText('1 case due')
})

test('recognizing works by tapping', async ({ page }) => {
  await begin(page, ['T perm', 'Ua perm', 'Y perm', 'OLL 27'])
  await page.goto('./#/recognize')
  await page.getByRole('button', { name: /^Start/ }).click()
  await page.waitForTimeout(100)
  await page.locator('.stage').click()
  await page.getByRole('button', { name: /Knew it/ }).click()
  await expect(page.locator('.count .digits')).toHaveAttribute('aria-label', '2')
  await page.locator('button.clock').click()
  await page.getByRole('button', { name: /Missed/ }).click()
  await expect(page.locator('.count .digits')).toHaveAttribute('aria-label', '3')
})

test('a new browser waits for your progress instead of starting you over', async ({ page }) => {
  const server = await new FakeServer().attach(page)
  server.delay = 1500
  server.rows.push(...['pll-t', 'pll-ua', 'oll-27', 'oll-45'].map((caseId, i) => ({ id: `00000000-0000-4000-8000-00000000000${i}`, at: 1_700_000_000_000 + i, type: 'known', caseId, known: true })))
  await loggedIn(page)
  await page.goto('./#/practice/pll-y')
  await expect(page.getByRole('status')).toContainText('Getting your progress')
  await page.goto('./#/today')
  await expect(page.getByRole('heading', { name: 'What do you know?' })).toHaveCount(0)
  await heading(page, 'Today')
  await expect(page.locator('.line').filter({ hasText: 'Recognize' })).toBeVisible()
})

test('pictures stay inside their boxes on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await begin(page, ['T perm'])
  await page.goto('./#/case/pll-t')
  const [box, pic] = await Promise.all([page.locator('.count').boundingBox(), page.locator('.swaps svg').boundingBox()])
  expect(pic!.y).toBeGreaterThanOrEqual(box!.y)
  expect(pic!.y + pic!.height).toBeLessThanOrEqual(box!.y + box!.height)
})

test('pressing Begin too soon is easy to undo', async ({ page }) => {
  await begin(page, [])
  const line = page.locator('.line').filter({ hasText: 'Nothing marked yet' })
  await line.click()
  await heading(page, 'What I know')
  await page.getByRole('button', { name: 'T perm', exact: true }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await heading(page, 'Today')
  await expect(line).toHaveCount(0)
  await page.getByRole('link', { name: 'Mark what I know' }).click()
  await expect(page.getByRole('button', { name: 'T perm', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test("a new browser that can't reach the server never starts you over", async ({ page }) => {
  const server = await new FakeServer().attach(page)
  server.rows.push({ id: '00000000-0000-4000-8000-000000000001', at: 1_700_000_000_000, type: 'known', caseId: 'pll-t', known: true } as never)
  server.down = true
  await loggedIn(page)
  await page.goto('./')
  await heading(page, 'No connection')
  // One try, one failure. A second try behind your back would swallow the button press.
  await page.waitForTimeout(300)
  expect(errors).toEqual(['Failed to load resource: net::ERR_FAILED'])
  errors = []
  server.down = false
  await page.getByRole('button', { name: 'Try again' }).click()
  await heading(page, 'Today')
  await expect(page.getByRole('link', { name: 'Mark what I know' })).toBeVisible()
})

for (const [width, height] of [[1440, 900], [1280, 720], [390, 844]] as const) {
  test(`the timer page holds still at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await begin(page, ['T perm'])
    await page.goto('./#/timer')
    await expect(page.locator('.scramble .moves li').nth(14)).toBeVisible()
    const look = () => page.evaluate(() => ({ scroll: scrollY, clock: Math.round(document.querySelector('.huge')!.getBoundingClientRect().top) }))
    const solve = async () => {
      await expect(page.locator('.scramble .moves li').nth(14)).toBeVisible()
      const seen = [await look()]
      await page.keyboard.down('Space')
      // The keyboard repeats a held key. Those used to scroll the page.
      for (let i = 0; i < 6; i++) { await page.keyboard.down('Space'); await page.waitForTimeout(80) }
      await expect(page.locator('.timer.armed')).toBeVisible()
      seen.push(await look())
      await page.keyboard.up('Space')
      await expect(page.locator('.timer.running')).toBeVisible()
      seen.push(await look())
      // Nothing gray left behind: the page is one color all the way across.
      const paint = await page.evaluate(() => [getComputedStyle(document.querySelector('.timer')!).backgroundColor, getComputedStyle(document.documentElement).backgroundColor])
      expect(paint[0]).toBe(paint[1])
      await page.keyboard.press('Space')
      await expect(page.locator('.timer.idle')).toBeVisible()
      seen.push(await look())
      return seen
    }
    const all = [...await solve(), ...await solve()]
    for (const s of all) expect(s).toEqual(all[0])
    expect(all[0].scroll).toBe(0)
    const spill = () => page.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight)
    if (width > 820) expect(await spill()).toBe(0)
  })
}

test('pages that fit the window never scroll a few pixels', async ({ page }) => {
  await begin(page, ['T perm', 'Ua perm', 'OLL 27', 'OLL 45'])
  for (const [width, height] of [[1440, 900], [1512, 860], [1920, 1080], [1280, 720]] as const) {
    await page.setViewportSize({ width, height })
    for (const route of ['timer', 'practice/pll-t', 'recognize']) {
      await page.goto(`./#/${route}`)
      await page.locator('.cube canvas').waitFor()
      await page.waitForTimeout(150)
      const spill = await page.evaluate(() => document.documentElement.scrollHeight - document.documentElement.clientHeight)
      expect(spill, `${route} at ${width} by ${height}`).toBe(0)
    }
  }
})

test('each day of solving is its own session, on a graph', async ({ page }) => {
  // 11 in the morning, so the days before are easy to count back to.
  await page.clock.setFixedTime(new Date('2027-01-06T11:00:00'))
  const server = await new FakeServer().attach(page)
  let n = 0
  const put = (at: string, ms: number, more = {}) => server.rows.push({ id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, at: new Date(at).getTime(), type: 'solve', ms, scramble: 'R U', ...more } as never)
  server.rows.push({ id: '00000000-0000-4000-8000-999999999999', at: 1_700_000_000_000, type: 'setting', key: 'started', value: true } as never)
  for (const [i, ms] of [30_000, 32_000, 31_000, 29_000, 33_000, 28_000].entries()) put(`2027-01-03T18:0${i}:00`, ms)
  put('2027-01-04T23:50:00', 26_000)
  put('2027-01-05T00:20:00', 24_000, { penalty: 2 }) // Still the night of the 4th.
  put('2027-01-05T00:30:00', 5_000, { penalty: 'dnf' })
  await loggedIn(page)
  await page.goto('./#/timer')
  await page.clock.resume()

  const graph = page.locator('.graph')
  const days = page.getByRole('slider', { name: 'Average for each day' })
  await expect(graph).toContainText('Today no solves yet')
  await expect(page.locator('.huge .digits')).toHaveAttribute('aria-label', '0.00')
  await expect(page.getByRole('button', { name: '+2' })).not.toBeVisible()
  await expect(page.locator('.plot .dot')).toHaveCount(2)

  // Looking is a hover, choosing is a click.
  const box = (await days.boundingBox())!
  await page.mouse.move(box.x + 60, box.y + 40)
  await expect(graph).toContainText('Sun, Jan 3 30.50 average, 6 solves')
  await page.mouse.move(box.x + 60, box.y - 200)
  await expect(graph).toContainText('Today')
  await page.mouse.click(box.x + box.width - 20, box.y + 40)
  await page.mouse.move(box.x + 60, box.y - 200)
  await expect(graph).toContainText('Mon, Jan 4 26.00 average, 3 solves')
  const list = page.getByLabel('Solves on Mon, Jan 4').locator('li')
  await expect(list).toHaveText(['3DNF', '226.00+', '126.00'])
  await days.press('ArrowLeft')
  await expect(page.locator('.facts')).toHaveText('Best of 530.67Best of 12–Day average30.50Best28.00')

  // A solve belongs to today, whatever you were looking at.
  await expect(page.locator('.scramble .moves li').nth(14)).toBeVisible()
  await page.keyboard.down('Space')
  await expect(page.locator('.timer.armed')).toBeVisible()
  await page.keyboard.up('Space')
  await page.waitForTimeout(150)
  await page.keyboard.press('Space')
  await expect(page.getByLabel('Solves today').locator('li')).toHaveCount(1)
  await expect(graph).toContainText('1 solve')
  await expect(page.locator('.plot .dot')).toHaveCount(3)
  await days.press('Home')
  await page.getByRole('button', { name: 'Back to today' }).click()
  await expect(page.getByLabel('Solves today').locator('li')).toHaveCount(1)
})

test('a saved setup mode that no longer exists falls back to Auto', async ({ page }) => {
  const server = await new FakeServer().attach(page)
  await loggedIn(page)
  const saved = { id: crypto.randomUUID(), at: Date.now() - 1000, type: 'setting', key: 'setupMode', value: 'camera' }
  server.rows.push(saved)
  await page.goto('./#/practice/pll-y')
  await expect(page.getByRole('button', { name: 'Auto' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Camera' })).toHaveCount(0)
})

test('settings open over the page you are on, and closing puts you right back', async ({ page }) => {
  const server = await new FakeServer().attach(page)
  await loggedIn(page)
  await page.goto('./#/practice/pll-y')
  const popup = page.getByRole('dialog', { name: 'Settings' })
  const open = page.getByRole('button', { name: 'Settings' })
  // The Y perm setup is on its way when settings open.
  await expect(page.locator('.moves.big .past').nth(1)).toBeVisible()
  await open.click()
  await expect(popup).toBeVisible()
  expect(page.url()).toContain('#/practice/pll-y')
  // Auto-play waits behind it, once the turn in progress lands.
  await page.waitForTimeout(500)
  const made = await page.locator('.moves.big .past').count()
  await page.waitForTimeout(1500)
  expect(await page.locator('.moves.big .past').count()).toBe(made)
  await popup.getByRole('slider').focus()
  await page.keyboard.press('ArrowRight')
  await expect(popup.locator('output')).toHaveText('0.45 s')
  await page.keyboard.press('Escape')
  await expect(popup).toHaveCount(0)
  await expect.poll(() => server.rows.length).toBe(1)
  await expect.poll(() => page.locator('.moves.big .past').count()).toBeGreaterThan(made)

  // The x and a click outside close it too.
  await open.click()
  await popup.getByRole('button', { name: 'Close' }).click()
  await expect(popup).toHaveCount(0)
  await open.click()
  await page.mouse.click(4, 450)
  await expect(popup).toHaveCount(0)

  // Space belongs to the page again, not to the Settings button.
  await page.goto('./#/timer')
  await open.click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Space')
  await expect(popup).toHaveCount(0)

  // Its link leads somewhere, so it closes on the way. An old address still works.
  await open.click()
  await popup.getByRole('link', { name: 'Mark what I know' }).click()
  await expect(popup).toHaveCount(0)
  await expect(page).toHaveURL(/#\/known$/)
  await page.goto('./#/settings')
  await expect(popup).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(popup).toHaveCount(0)
  await expect(page).toHaveURL(/#\/today$/)
})

test('clicking a move in the algorithm takes the cube to that spot', async ({ page }) => {
  await new FakeServer().attach(page)
  // One with middle turns, which move the centers too, and one drawn partly gray.
  for (const id of ['pll-ub', 'f2l-5']) {
    const c = ALL_CASES.find((x) => x.id === id)!
    const alg = parseAlg(c.alg)
    const start = caseState(c)
    const only = stickersFor(c, start)
    const before = (n: number) => [...applyMoves(start, alg.slice(0, n))].map((home, slot, all) => (!only || only.has(home) ? faceAt(Uint8Array.from(all), slot) : 'muted')).join('')
    await page.goto(`./#/case/${id}`)
    const moves = page.locator('.chunks.big li')
    await expect(moves).toHaveCount(alg.length)
    await expect.poll(() => stickers(page)).toBe(before(0))
    for (const i of [alg.length - 1, 2, 4, 1]) {
      await moves.nth(i).getByRole('button').click()
      await expect(moves.nth(i)).toHaveClass('now')
      expect(await stickers(page), `${id} before move ${i + 1}`).toBe(before(i))
    }
    // Space carries on from there, and jumping mid-play stops it.
    await page.keyboard.press('Space')
    await expect(moves.nth(3)).toHaveClass('now')
    await moves.nth(2).getByRole('button').click()
    await page.waitForTimeout(900)
    await expect(moves.nth(2)).toHaveClass('now')
    expect(await stickers(page)).toBe(before(2))
    await moves.first().getByRole('button').click()
    expect(await stickers(page)).toBe(before(0))
  }
})

test('watching the solution again starts it over, and moving on ends it', async ({ page }) => {
  await begin(page, ['T perm'])
  await page.goto('./#/practice/pll-y')
  await page.getByRole('button', { name: 'Letters' }).click()
  await page.locator('.moves.big li').first().waitFor()
  await page.getByRole('button', { name: /Setup done/ }).click()
  const start = await stickers(page)
  await page.keyboard.press('a')
  const watch = page.getByRole('button', { name: 'Watch' })
  for (const gap of [900, 350, 60, 0]) { await watch.click(); await page.waitForTimeout(gap) }
  await page.keyboard.press('w')
  // Only one of them is left, so it ends solved and stays that way.
  await expect.poll(() => stickers(page), { timeout: 40_000 }).toMatch(SOLVED)
  await page.waitForTimeout(1500)
  expect(await stickers(page)).toMatch(SOLVED)

  // Solving puts the case back, even partway through.
  await watch.click()
  await page.waitForTimeout(1200)
  await page.keyboard.press('Space')
  expect(await stickers(page)).toBe(start)
  await page.waitForTimeout(1200)
  expect(await stickers(page)).toBe(start)

  // Rating it mid-way leaves the next problem's cube alone.
  await page.keyboard.press('Space')
  await watch.click()
  await page.waitForTimeout(700)
  await page.keyboard.press('1')
  await expect(page.getByRole('button', { name: /Setup done/ })).toBeVisible()
  for (let i = 0; i < 5; i++) { expect(await stickers(page)).toMatch(SOLVED); await page.waitForTimeout(250) }
})

test('pausing and playing mid-turn never makes a turn twice', async ({ page }) => {
  const server = await new FakeServer().attach(page)
  await loggedIn(page)
  // No wait between turns, so there's always one moving.
  const quick = { id: crypto.randomUUID(), at: Date.now() - 1000, type: 'setting', key: 'pause', value: 0 }
  server.rows.push(quick)
  await page.goto('./#/case/pll-t')
  const c = ALL_CASES.find((x) => x.id === 'pll-t')!
  const drawn = (state: ReturnType<typeof caseState>) => [...state].map((_, slot) => faceAt(state, slot)).join('')
  await expect.poll(() => stickers(page)).toBe(drawn(caseState(c)))
  await page.keyboard.press('Space')
  // Pressed twice each time, so it's still playing after. Stop well before the end, where a press means "again".
  const past = page.locator('.chunks.big .past')
  for (let i = 0; i < 12 && (await past.count()) < 9; i++) {
    await page.waitForTimeout(70)
    await page.keyboard.press('Space')
    await page.keyboard.press('Space')
    await expect(page.getByRole('button', { name: /^Pause/ }), `after pair ${i + 1}`).toBeVisible({ timeout: 1000 })
  }
  await expect(page.getByRole('button', { name: /Play again/ })).toBeVisible({ timeout: 20_000 })
  expect(await stickers(page)).toBe(drawn(applyMoves(caseState(c), parseAlg(c.alg))))

  // The same for a setup, with restarts thrown in.
  await page.goto('./#/practice/pll-y')
  await expect(page.locator('.moves.big li').first()).toBeVisible()
  await page.waitForTimeout(1500)
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(70)
    if (i % 4 === 3) { await page.keyboard.press('r'); await page.waitForTimeout(1500) }
    else { await page.keyboard.press('Space'); await page.keyboard.press('Space') }
    if (await page.getByRole('button', { name: /^Solve/ }).isVisible()) break
  }
  await expect(page.getByRole('button', { name: /^Solve/ })).toBeVisible({ timeout: 20_000 })
  const setup = (await page.locator('.moves.big li').allTextContents()).map((m) => m.replace('′', "'"))
  expect(await stickers(page)).toBe(drawn(applyMoves(SOLVED_STATE, setup)))
})

test('a case page steps with arrows and resets with r', async ({ page }) => {
  await new FakeServer().attach(page)
  const c = ALL_CASES.find((x) => x.id === 'pll-ub')!
  const alg = parseAlg(c.alg)
  const before = (n: number) => { const s = applyMoves(caseState(c), alg.slice(0, n)); return [...s].map((_, slot) => faceAt(s, slot)).join('') }
  for (const route of ['case', 'learn']) {
    await page.goto('about:blank')
    await page.goto(`./#/${route}/pll-ub`)
    const past = page.locator('.chunks.big .past')
    await expect.poll(() => stickers(page)).toBe(before(0))
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => stickers(page)).toBe(before(1))
    // Faster than it turns, and none get lost.
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight')
    await expect(past).toHaveCount(5)
    await expect.poll(() => stickers(page)).toBe(before(5))
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft')
    await expect(past).toHaveCount(2)
    await expect.poll(() => stickers(page)).toBe(before(2))
    for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowRight')
    await expect(past).toHaveCount(alg.length)
    await expect.poll(() => stickers(page)).toBe(before(alg.length))
    // Reset stops it as well, even while it's playing.
    await page.keyboard.press('r')
    await page.keyboard.press('Space')
    await expect(past).toHaveCount(1)
    await page.keyboard.press('r')
    await page.waitForTimeout(900)
    await expect(past).toHaveCount(0)
    expect(await stickers(page)).toBe(before(0))
    // Typing an algorithm isn't a shortcut.
    await page.keyboard.press('ArrowRight')
    await expect(past).toHaveCount(1)
    await page.getByLabel('Paste your own').fill('')
    await page.getByLabel('Paste your own').press('r')
    await expect(past).toHaveCount(1)
  }
})

/** One problem, from its setup in letters to a rating. */
const doOne = async (page: Page, rating = '1') => {
  await expect(page.getByRole('button', { name: /Setup done/ })).toBeVisible()
  await page.locator('.moves.big li').first().waitFor()
  for (let k = 0; k < 3; k++) { await page.keyboard.press('Space'); await page.waitForTimeout(80) }
  await page.keyboard.press(rating)
}
const counter = (page: Page) => page.locator('.count .digits').first()
const countIs = (page: Page, n: number) => expect(counter(page)).toHaveAttribute('aria-label', String(n))

test('a time by accident can be redone, a rating undone, and a lesson picked up where you left it', async ({ page }) => {
  await begin(page, ['T perm'])
  await page.goto('./#/practice/pll-y')
  await page.getByRole('button', { name: 'Letters' }).click()
  await doOne(page)
  await countIs(page, 2)

  // Space too early: redo keeps the cube on the case, with no new setup.
  await page.locator('.moves.big li').first().waitFor()
  await page.keyboard.press('Space')
  const start = await stickers(page)
  await page.keyboard.press('Space')
  await page.keyboard.press('Space')
  await page.getByRole('button', { name: /^Redo/ }).click()
  await expect(page.getByRole('button', { name: /^Solve/ })).toBeVisible()
  await countIs(page, 2)
  expect(await stickers(page)).toBe(start)
  // The same with the key, while the clock runs.
  await page.keyboard.press('Space')
  await expect(page.locator('button.clock')).toBeVisible()
  await page.keyboard.press('r')
  await expect(page.getByRole('button', { name: /^Solve/ })).toBeVisible()
  await page.keyboard.press('Space')
  await page.waitForTimeout(80)
  await page.keyboard.press('Space')
  await page.keyboard.press('3')
  await countIs(page, 3)

  // Wrong button: undo goes back to give it again.
  await page.getByRole('button', { name: /^Undo last/ }).click()
  await countIs(page, 2)
  await expect.poll(() => stickers(page)).toBe(start)
  await page.keyboard.press('1')
  await countIs(page, 3)

  // Leave, come back tomorrow or after a reload, and it's all still there.
  await nav(page, 'Today')
  await page.goto('./#/case/pll-y')
  await page.reload()
  await page.getByRole('link', { name: 'Continue, 2 of 12 done' }).click()
  await countIs(page, 3)
  await doOne(page)
  await countIs(page, 4)
  await page.getByRole('button', { name: 'Start over' }).click()
  await countIs(page, 1)
  await page.goto('./#/case/pll-y')
  await expect(page.getByRole('link', { name: /^Practice/ })).toBeVisible()
  // The undone miss doesn't count, and neither do the redone tries.
  await expect(page.locator('.facts')).toContainText('Tries3')
  await expect(page.locator('.facts')).toContainText('Misses0')

  // Resetting the case makes it new.
  await page.getByRole('button', { name: 'Reset this case' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.locator('.facts')).toContainText('Tries3')
  await page.getByRole('button', { name: 'Reset this case' }).click()
  await page.getByRole('button', { name: 'Erase' }).click()
  await expect(page.locator('.facts')).toHaveCount(0)
  // Saving to the browser takes a moment.
  await page.waitForTimeout(500)
  await page.reload()
  await expect(page.getByRole('button', { name: 'I already know this one' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reset this case' })).toHaveCount(0)
})

test('leaving a recognize round or a review keeps your place', async ({ page }) => {
  await begin(page, ['T perm', 'Ua perm', 'Y perm', 'OLL 27', 'OLL 45'])
  await page.goto('./#/recognize')
  await page.keyboard.press('Space')
  const title = () => page.getByRole('heading', { level: 1 }).textContent()
  const names: string[] = []
  for (let i = 0; i < 2; i++) { await countIs(page, i + 1); await page.waitForTimeout(60); await page.keyboard.press('Space'); names.push((await title())!); await page.keyboard.press('1') }
  // An accidental stop goes to the end of the round.
  await page.keyboard.press('Space')
  const early = (await title())!
  await page.keyboard.press('r')
  await countIs(page, 3)
  // Undo returns to the answer before.
  await page.keyboard.press('u')
  await countIs(page, 2)
  await heading(page, names[1])
  await page.keyboard.press('2')
  await countIs(page, 3)

  await nav(page, 'Today')
  const line = page.locator('.line').filter({ hasText: 'Recognize' })
  await expect(line).toContainText('2 of 5 done')
  await expect(line).toContainText('Continue')
  await page.reload()
  await line.click()
  await countIs(page, 3)
  await page.keyboard.press('Space')
  for (let i = 3; i <= 5; i++) { await countIs(page, i); await page.waitForTimeout(60); await page.keyboard.press('Space'); names.push((await title())!); await page.keyboard.press('1') }
  expect(new Set(names).size).toBe(5)
  expect(names[4]).toBe(early)
  await expect(page.getByText('4 of 5 known')).toBeVisible()
  await nav(page, 'Today')
  await expect(page.locator('.line.done').filter({ hasText: 'Recognize' })).toContainText('Done for today')
})

test('a setup can be clicked and stepped to any spot, even after it ends', async ({ page }) => {
  await begin(page, ['T perm'])
  await page.goto('./#/practice/pll-y')
  const moves = page.locator('.moves.big li')
  const past = page.locator('.moves.big .past')
  await moves.first().waitFor()
  const setup = (await moves.allTextContents()).map((m) => m.replace('′', "'"))
  const after = (n: number) => { const s = applyMoves(SOLVED_STATE, setup.slice(0, n)); return [...s].map((_, slot) => faceAt(s, slot)).join('') }
  const isAt = async (n: number) => { await expect(past).toHaveCount(n); await expect.poll(() => stickers(page)).toBe(after(n)) }
  // Clicking while it plays goes there and stops.
  await expect(past).toHaveCount(1)
  for (const n of [6, 2, 5]) { await moves.nth(n).getByRole('button').click(); await isAt(n) }
  await page.waitForTimeout(900)
  await isAt(5)
  // Fast presses all count.
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight')
  await isAt(8)
  await page.keyboard.press('ArrowLeft')
  await isAt(7)
  // Playing carries on from there, to the case.
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: /^Solve/ })).toBeVisible({ timeout: 30_000 })
  await isAt(setup.length)
  // Back into the setup from the end, by key and by click, also while the solution is playing.
  await page.keyboard.press('ArrowLeft')
  await isAt(setup.length - 1)
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('button', { name: /^Solve/ })).toBeVisible()
  await isAt(setup.length)
  await page.keyboard.press('a')
  await page.keyboard.press('w')
  await page.waitForTimeout(700)
  await moves.nth(3).getByRole('button').click()
  await page.waitForTimeout(900)
  await isAt(3)
  // Solving right after a step back starts from the case.
  await moves.last().getByRole('button').click()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('button', { name: /^Solve/ })).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Space')
  await page.waitForTimeout(600)
  expect([after(setup.length), after(setup.length - 1)]).toContain(await stickers(page))
})

test('solving a step your own way changes what comes next, and you rate what you really got', async ({ page }) => {
  const server = await new FakeServer().attach(page)
  await loggedIn(page)
  const first = { seed: 'a', parts: [{ caseId: 'f2l-5' }] }
  const chain = { seed: 'mine', parts: [{ caseId: 'f2l-5' }, { caseId: 'oll-27' }, { caseId: 'pll-t' }] }
  // Another listed algorithm for the pair, which leaves a different last layer.
  const laid = layOut(chain)
  const other = ALL_CASES.find((c) => c.id === 'f2l-5')!.alts!.find((a) => { const r = didDifferently(laid, 0, a, (x) => x); return r.ok && r.ways[0].steps[1]?.caseId !== 'oll-27' })!
  const result = didDifferently(laid, 0, other, (x) => x)
  const met = result.ok ? result.ways[0].steps.map((x) => ALL_CASES.find((c) => c.id === x.caseId)!) : []
  for (const caseId of new Set(['f2l-5', 'oll-27', 'pll-t', met[1].id])) { const e = { id: crypto.randomUUID(), at: Date.now() - 9e8, type: 'known', caseId, known: true }; server.rows.push(e) }
  await page.addInitScript((run) => { if (!localStorage.getItem('learncubing-runs')) localStorage.setItem('learncubing-runs', JSON.stringify({ 'lesson/f2l-5/0': run })) }, { day: '2026-01-01', items: [first, chain, first], rows: [{ names: 'F2L 5', ms: 1000, rating: 'got' }], saved: [[]] })
  await page.goto('./#/practice/f2l-5')
  await countIs(page, 2)
  await page.getByRole('button', { name: 'Letters' }).click()
  await page.locator('.moves.big li').first().waitFor()
  for (let k = 0; k < 3; k++) { await page.keyboard.press('Space'); await page.waitForTimeout(80) }
  const steps = page.locator('.steps > li')
  await expect(steps.nth(1)).toContainText('OLL 27')
  await expect(steps.nth(2)).toContainText('T perm')

  await steps.first().getByRole('button', { name: 'Did it differently' }).click()
  const box = page.getByLabel('What you did')
  await box.fill("R U R' U'")
  await expect(steps.first().getByRole('status')).toContainText("doesn't finish the pair")
  await expect(page.getByRole('button', { name: 'Use it' })).toBeDisabled()
  await box.fill(other)
  await expect(steps.first().getByRole('status')).toContainText(`That works. Next was ${met[1].name}`)
  await page.screenshot({ path: 'test-results/different-form.png' })
  await box.press('Enter')
  await expect(steps).toHaveCount(met.length)
  for (const [i, c] of met.entries()) await expect(steps.nth(i)).toContainText(c.name)
  await page.screenshot({ path: 'test-results/different-used.png' })
  // The new solution really solves it.
  await page.keyboard.press('w')
  await expect.poll(() => stickers(page), { timeout: 40_000 }).toMatch(SOLVED)

  // Change back, and do it again.
  await page.getByRole('button', { name: 'Change back' }).click()
  await expect(steps.nth(1)).toContainText('OLL 27')
  await steps.first().getByRole('button', { name: 'Did it differently' }).click()
  await box.fill(other)
  await page.getByRole('button', { name: 'Use it' }).click()
  await page.getByRole('button', { name: 'Always use this' }).click()
  await expect(steps.first()).toContainText('Your algorithm for F2L 5')
  const learned = met.filter((c) => ['f2l-5', 'oll-27', 'pll-t', met[1].id].includes(c.id))
  for (let i = 0; i < learned.length; i++) { await countIs(page, 2); await page.keyboard.press('1') }
  await countIs(page, 3)
  // What got saved is what was really solved.
  await nav(page, 'Today')
  const tries = () => server.rows.map((r) => r as unknown as { type: string; caseId: string }).filter((r) => r.type === 'attempt').map((r) => r.caseId)
  await expect.poll(tries).toEqual(learned.map((c) => c.id))
  await page.goto('./#/case/f2l-5')
  expect((await page.locator('.chunks.big li').allTextContents()).join(' ').replaceAll('′', "'")).toBe(other)
})
