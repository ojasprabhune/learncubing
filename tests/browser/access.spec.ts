// Anyone can look around. Only the password saves.
import { expect, test, type Page } from '@playwright/test'
import { FakeServer, loggedIn, typePassword } from './server.ts'

const known = (id: string, caseId: string) => ({ id: `00000000-0000-4000-8000-${id.padStart(12, '0')}`, at: 1_798_000_000_000, type: 'known', caseId, known: true })
const stored = (page: Page) => page.evaluate(() => new Promise<number>((resolve) => {
  const q = indexedDB.open('learncubing')
  q.onsuccess = () => { const r = q.result.transaction('events').objectStore('events').count(); r.onsuccess = () => { q.result.close(); resolve(r.result) } }
}))
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Log in to save' })
const row = (page: Page, name: string) => page.getByRole('row').filter({ has: page.getByRole('link', { name, exact: true }) })

async function solveAll(page: Page, count: number) {
  await page.getByRole('button', { name: 'Letters' }).click()
  for (let i = 0; i < count; i++) {
    await page.getByRole('button', { name: /Setup done/ }).waitFor()
    await page.locator('.moves.big li').first().waitFor()
    for (let k = 0; k < 3; k++) { await page.keyboard.press('Space'); await page.waitForTimeout(40) }
    const cases = await page.locator('.steps > li').count()
    for (let k = 0; k < cases; k++) await page.keyboard.press('1')
  }
}

test('a visitor can look at everything and practice, and nothing is saved or sent', async ({ page }) => {
  const server = await new FakeServer().attach(page)
  server.rows.push(known('1', 'pll-t'))
  await page.goto('./')
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible()
  await page.goto('./#/cases/pll')
  // The owner's progress isn't shown to visitors.
  await expect(row(page, 'T perm')).not.toContainText('Known')
  await page.goto('./#/practice/pll-t')
  await solveAll(page, 12)
  await expect(page.getByText('Not saved.')).toBeVisible()
  await page.goto('./#/timer')
  await expect(page.locator('.scramble .moves li').nth(14)).toBeVisible()
  await page.keyboard.down('Space'); await expect(page.locator('.timer.armed')).toBeVisible(); await page.keyboard.up('Space')
  await page.waitForTimeout(200)
  await page.keyboard.press('Space')
  await expect(page.getByText('Not saved.')).toBeVisible()
  expect(await stored(page)).toBe(0)
  expect(server.calls).toEqual([])
  await page.reload()
  await expect(page.getByText('Not saved.')).toHaveCount(0)
})

test('every way of changing saved things asks for the password', async ({ page }) => {
  const server = await new FakeServer().attach(page)
  const asks = async (act: () => Promise<unknown>) => { await act(); await expect(dialog(page)).toBeVisible(); await page.getByRole('button', { name: 'Cancel' }).click(); await expect(dialog(page)).toHaveCount(0) }
  await page.goto('./#/case/pll-t')
  await asks(() => page.getByRole('button', { name: 'I already know this one' }).click())
  await asks(() => page.locator('.swap ul button').nth(1).click())
  await page.getByLabel('Paste your own').fill("R U R' U' R' F R2 U' R' U' R U R' F'")
  await asks(() => page.getByRole('button', { name: 'Use it' }).click())
  await page.goto('./#/known')
  await page.getByRole('button', { name: 'T perm', exact: true }).click()
  await asks(() => page.getByRole('button', { name: 'Save', exact: true }).click())
  await page.goto('./#/settings')
  await asks(() => page.getByRole('button', { name: 'Open now' }).click())
  await asks(() => page.getByRole('button', { name: 'Import' }).click())
  await asks(() => page.getByRole('dialog', { name: 'Settings' }).getByRole('button', { name: 'Log in' }).click())
  expect(await stored(page)).toBe(0)
  expect(server.calls).toEqual([])
})

test('a wrong password saves nothing, the right one finishes what you clicked', async ({ page }) => {
  const server = await new FakeServer().attach(page)
  await page.goto('./#/case/pll-y')
  await page.getByRole('button', { name: 'I already know this one' }).click()
  await expect(page.getByLabel('Your lifefolders password')).toBeFocused()
  await typePassword(page, 'guess')
  await expect(dialog(page)).toContainText("That's not the password.")
  await typePassword(page, 'pässword')
  await expect(dialog(page)).toContainText("That's not the password.")
  expect(await page.evaluate(() => localStorage.getItem('life_token'))).toBeNull()
  expect(server.rows).toEqual([])
  await typePassword(page)
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Remove from my reviews' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Log in' })).toHaveCount(0)
  await page.goto('./#/cases/pll')
  await expect.poll(() => server.rows.length).toBe(1)
})

test('logging in brings your progress, keeps this visit, and never unmarks what you know', async ({ page }) => {
  const server = await new FakeServer().attach(page)
  for (let i = 0; i < 120; i++) server.rows.push({ ...known(String(i + 1), 'pll-t'), type: 'solve', ms: 20_000, scramble: 'R U' } as never)
  server.rows.push(known('900', 'pll-ua'))
  await page.goto('./#/timer')
  await expect(page.locator('.scramble .moves li').nth(14)).toBeVisible()
  await page.keyboard.down('Space'); await expect(page.locator('.timer.armed')).toBeVisible(); await page.keyboard.up('Space')
  await page.waitForTimeout(150)
  await page.keyboard.press('Space')
  await page.goto('./#/known')
  await page.getByRole('button', { name: 'T perm', exact: true }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await typePassword(page)
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()
  await page.goto('./#/cases/pll')
  await expect(row(page, 'T perm')).toContainText('Known')
  await expect(row(page, 'Ua perm')).toContainText('Known')
  // 121 already there, plus the visit's solve, the tick and "started".
  await expect.poll(() => server.rows.length).toBe(124)
  await page.goto('./#/timer')
  await expect(page.getByLabel('Solves today').locator('li')).toHaveCount(1)
  await page.getByRole('slider', { name: 'Average for each day' }).press('ArrowLeft')
  await expect(page.locator('.graph')).toContainText('20.00 average, 120 solves')
})

test('works offline, then catches up, on a second device too', async ({ page, browser }) => {
  const server = await new FakeServer().attach(page)
  await loggedIn(page)
  await page.goto('./#/case/pll-t')
  await expect.poll(() => server.calls.length).toBeGreaterThan(0)
  server.down = true
  await page.getByRole('button', { name: 'I already know this one' }).click()
  await page.goto('./#/settings')
  await expect(page.getByText("1 not sent yet. The server can't be reached.")).toBeVisible()
  // Logging out now would lose it, so it refuses.
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page.locator('p.bad[role=status]')).toContainText('would lose them')
  await page.reload()
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByText('1 not sent yet')).toBeVisible()
  server.down = false
  await page.evaluate(() => dispatchEvent(new Event('online')))
  await expect(page.getByText('Everything is saved')).toBeVisible()
  expect(server.rows.length).toBe(1)

  const other = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  await server.attach(other)
  await loggedIn(other)
  await other.goto(new URL('./#/cases/pll', page.url()).href)
  await expect(row(other, 'T perm')).toContainText('Known')
  await other.context().close()

  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page.getByText('Looking around')).toBeVisible()
  expect(await stored(page)).toBe(0)
  expect(await page.evaluate(() => localStorage.getItem('life_token'))).toBeNull()
  expect(server.rows.length).toBe(1)
})

test('progress from before there was a login is kept and sent', async ({ page }) => {
  const server = await new FakeServer().attach(page)
  await page.route('**/old', (r) => r.fulfill({ contentType: 'text/html', body: 'old' }))
  await page.goto('./old')
  await page.evaluate((e) => new Promise<void>((resolve) => {
    const q = indexedDB.open('learncubing', 1)
    q.onupgradeneeded = () => q.result.createObjectStore('events', { keyPath: 'id' })
    q.onsuccess = () => { const t = q.result.transaction('events', 'readwrite'); t.objectStore('events').put(e); t.oncomplete = () => { q.result.close(); resolve() } }
  }), known('5', 'pll-t'))
  await page.goto('./#/cases/pll')
  await expect(row(page, 'T perm')).toContainText('Known')
  expect(server.rows).toEqual([])
  await page.getByRole('button', { name: 'Log in' }).click()
  await typePassword(page)
  await expect.poll(() => server.rows.length).toBe(1)
  await expect(row(page, 'T perm')).toContainText('Known')
})

test('a changed password stops saving and says so', async ({ page }) => {
  const server = await new FakeServer().attach(page)
  await loggedIn(page)
  server.password = 'new one'
  await page.goto('./#/cases')
  await expect(page.getByRole('alert')).toContainText('password has changed')
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible()
})

test('results go in batches, not one at a time', async ({ page }) => {
  const server = await new FakeServer().attach(page)
  await loggedIn(page)
  await page.goto('./#/practice/pll-t')
  await expect.poll(() => server.calls.length).toBe(1)
  await solveAll(page, 12)
  await expect(page.getByText('12 of 12 clean')).toBeVisible()
  // 12 tries, the lesson itself, and the switch to letters.
  await expect.poll(() => server.rows.length).toBe(14)
  expect(server.calls.filter((c) => c.method === 'POST').length).toBe(1)
})
