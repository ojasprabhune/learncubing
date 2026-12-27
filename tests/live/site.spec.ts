import { expect, test } from '@playwright/test'
import { FakeServer, loggedIn } from '../browser/server.ts'

const LIVE = !!process.env.LIVE_URL

test('the built site works for a visitor and opens without a connection', async ({ page, context }) => {
  if (!LIVE) await new FakeServer().attach(page)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`) })

  await page.goto('./')
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.fonts.check('500 40px "neue-haas-grotesk-display"'))).toBe(true)

  await page.goto('./#/practice/pll-t')
  await expect(page.locator('.moves.big li').nth(5)).toBeVisible()
  await expect.poll(() => page.locator('.moves.big .past').count(), { timeout: 10_000 }).toBeGreaterThan(1)
  await page.goto('./#/timer')
  await expect(page.locator('.scramble .moves li').nth(14)).toBeVisible()

  // One visit under the service worker, then pull the plug.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}))
  await page.reload()
  await expect(page.locator('.scramble .moves li').nth(14)).toBeVisible()
  await page.goto('./#/practice/pll-t')
  await expect(page.locator('.moves.big li').nth(5)).toBeVisible()
  await page.waitForTimeout(500)
  expect(errors).toEqual([])
  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('.moves.big li').nth(5)).toBeVisible()
  await page.goto('./#/cases/pll')
  await expect(page.getByRole('link', { name: 'T perm', exact: true })).toBeVisible()
})

// Against the real address this only ever sends a wrong password, so it can't change anything.
test('a wrong password is refused', async ({ page }) => {
  test.setTimeout(120_000)
  if (!LIVE) await new FakeServer().attach(page)
  await page.goto('./#/case/pll-t')
  await page.getByRole('button', { name: 'I already know this one' }).click()
  await page.getByLabel('Your lifefolders password').fill('not the password')
  await page.getByRole('dialog').getByRole('button', { name: 'Log in', exact: true }).click()
  await expect(page.getByText("That's not the password.")).toBeVisible({ timeout: 90_000 })
  expect(await page.evaluate(() => localStorage.getItem('life_token'))).toBeNull()
})

test('saved progress comes back', async ({ page }) => {
  test.skip(LIVE, 'needs a real password')
  const server = await new FakeServer().attach(page)
  await loggedIn(page)
  await page.goto('./')
  await page.getByRole('button', { name: 'T perm', exact: true }).click()
  await page.getByRole('button', { name: 'Begin' }).click()
  await expect.poll(() => server.rows.length).toBe(2)
  await page.goto('./#/cases/pll')
  await expect(page.getByRole('row').filter({ hasText: 'T perm' })).toContainText('Known')
})
