import { expect, test } from '@playwright/test'

test('the built site works, keeps progress, and opens without a connection', async ({ page, context }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`) })

  await page.goto('./')
  await page.getByRole('button', { name: 'T perm', exact: true }).click()
  await page.getByRole('button', { name: 'Begin' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()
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
  await expect(page.getByRole('row').filter({ hasText: 'T perm' })).toContainText('Known')
})
