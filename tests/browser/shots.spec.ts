// Pictures of every screen, for looking at. Not a pass or fail check on its own,
// but it does fail on any console error or anything wider than the window.
import { expect, test, type Page } from '@playwright/test'
import { FakeServer, loggedIn, typePassword } from './server.ts'

const seed = async (page: Page, known: string[] = ['pll-t', 'pll-ua', 'pll-ub', 'pll-jb', 'oll-27', 'oll-26', 'oll-45', 'f2l-4', 'f2l-3']) => {
  const server = await new FakeServer().attach(page)
  await loggedIn(page)
  const put = (e: object) => server.rows.push({ id: crypto.randomUUID(), ...e })
  const old = Date.now() - 6 * 86_400_000
  known.forEach((caseId, i) => { put({ at: old + i, type: 'known', caseId, known: true }); put({ at: old + 9000 + i, type: 'attempt', caseId, rating: i % 4 === 3 ? 'forgot' : 'got', ms: 1400 + i * 230, mode: 'review' }) })
  // Twelve days of solves, slowly getting faster, the last of them today.
  for (let d = 0; d < 12; d++) for (let i = 0; i < 9 + ((d * 5) % 8); i++) { const ms = 28_400 - d * 260 + ((d * 977) % 900) - i * 40 + ((i * 7919) % 2900); put({ at: Date.now() - (11 - d + (d < 6 ? 2 : 0)) * 86_400_000 - 900_000 + i * 40_000, type: 'solve', ms, scramble: "R U R' U'", splits: [ms * 0.14, ms * 0.66, ms * 0.82].map(Math.round) }) }
  put({ at: old - 5, type: 'setting', key: 'started', value: true })
}

const screens = [
  ['visitor', '#/today', false], ['today', '#/today', true], ['cases-pll', '#/cases/pll', true], ['cases-f2l', '#/cases/f2l', true], ['case', '#/case/pll-t', true],
  ['learn-f2l', '#/learn/f2l-5', true], ['learn-adv', '#/learn/adv-2', true], ['practice', '#/practice/pll-y', true], ['timer', '#/timer', true], ['settings', '#/settings', true],
  ['cases-oll', '#/cases/oll', true], ['case-ub', '#/case/pll-ub', true], ['case-na', '#/case/pll-na', true],
] as const

for (const [size, viewport] of [['laptop', { width: 1440, height: 800 }], ['phone', { width: 390, height: 844 }]] as const) {
  for (const [name, hash, seeded] of screens) {
    test(`${size} ${name}`, async ({ page }) => {
      const errors: string[] = []
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
      page.on('pageerror', (e) => errors.push(String(e)))
      await page.setViewportSize(viewport)
      if (seeded) await seed(page)
      else await new FakeServer().attach(page)
      await page.goto('about:blank')
      await page.goto('./' + hash)
      await page.waitForTimeout(name === 'practice' ? 3600 : 1300)
      const spill = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      await page.screenshot({ path: `test-results/screens/${size}-${name}.png` })
      expect(errors).toEqual([])
      expect(spill, 'content wider than the window').toBeLessThanOrEqual(0)
    })
  }
}

for (const [size, viewport] of [['laptop', { width: 1440, height: 800 }], ['phone', { width: 390, height: 844 }]] as const) {
  test(`${size} arrow and rating a chain`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await seed(page)
    await page.goto('about:blank')
    await page.goto('./#/practice/pll-y')
    await page.waitForTimeout(700)
    await page.screenshot({ path: `test-results/screens/${size}-arrow.png` })
    await page.getByRole('button', { name: 'Letters' }).click()
    for (let i = 0; i < 10; i++) {
      await page.getByRole('button', { name: /Setup done/ }).waitFor()
      await page.locator('.moves.big li').first().waitFor()
      for (let k = 0; k < 3; k++) { await page.keyboard.press('Space'); await page.waitForTimeout(80) }
      if (i === 9) break
      await page.keyboard.press('1')
    }
    await page.keyboard.press('1')
    await page.screenshot({ path: `test-results/screens/${size}-chain.png`, fullPage: size === 'phone' })
  })
}

for (const [size, viewport] of [['laptop', { width: 1440, height: 800 }], ['phone', { width: 390, height: 844 }]] as const) {
  test(`${size} logging in for the first time`, async ({ page }) => {
    await new FakeServer().attach(page)
    await page.setViewportSize(viewport)
    await page.goto('./#/case/f2l-5')
    await page.waitForTimeout(700)
    await page.getByRole('button', { name: 'Log in' }).click()
    await typePassword(page, 'guess')
    await page.getByText("That's not the password.").waitFor()
    await page.screenshot({ path: `test-results/screens/${size}-login.png` })
    await typePassword(page)
    await page.goto('./#/today')
    await page.getByRole('heading', { name: 'What do you know?' }).waitFor()
    await page.waitForTimeout(500)
    await page.screenshot({ path: `test-results/screens/${size}-start.png` })
    await page.getByRole('button', { name: /^Begin/ }).click()
    await page.waitForTimeout(500)
    await page.screenshot({ path: `test-results/screens/${size}-begun.png` })
  })
}

for (const [size, viewport] of [['laptop', { width: 1440, height: 800 }], ['phone', { width: 390, height: 844 }]] as const) {
  test(`${size} recognizing`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await seed(page)
    await page.goto('about:blank')
    await page.goto('./#/recognize')
    await page.waitForTimeout(700)
    await page.screenshot({ path: `test-results/screens/${size}-recognize-ready.png` })
    await page.keyboard.press('Space')
    await page.waitForTimeout(500)
    await page.screenshot({ path: `test-results/screens/${size}-recognize-looking.png` })
    // Answer until a PLL comes up, for the picture with arrows and a cue.
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Space')
      if (/perm/.test((await page.getByRole('heading', { level: 1 }).textContent())!)) break
      await page.keyboard.press('1')
    }
    await page.waitForTimeout(200)
    await page.screenshot({ path: `test-results/screens/${size}-recognize-answer.png` })
  })
}

for (const [size, viewport] of [['laptop', { width: 1440, height: 800 }], ['phone', { width: 390, height: 844 }]] as const) {
  test(`${size} during a solve`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await seed(page)
    await page.goto('about:blank')
    await page.goto('./#/timer')
    await page.locator('.scramble .moves li').nth(14).waitFor()
    await page.keyboard.down('Space')
    await page.locator('.timer.armed').waitFor()
    await page.keyboard.up('Space')
    await page.waitForTimeout(300)
    await page.screenshot({ path: `test-results/screens/${size}-solving.png` })
  })
}
