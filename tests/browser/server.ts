// Stands in for the lifefolders backend, so tests never touch the real one.
import type { Page } from '@playwright/test'

export const PASSWORD = 'open sesame 100%'

export class FakeServer {
  rows: { id: string }[] = []
  password = PASSWORD
  down = false
  /** Takes this long to answer, like a server waking up. */
  delay = 0
  /** Every request that got through or was refused. */
  calls: { method: string; ok: boolean; count: number }[] = []

  async attach(page: Page) {
    await page.context().route('https://lifefolders-api.onrender.com/**', async (route) => {
      const request = route.request()
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type' }
      if (this.down) return route.abort()
      if (this.delay) await new Promise((r) => setTimeout(r, this.delay))
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 200, headers })
      const allowed = request.headers().authorization === `Bearer ${this.password}`
      const sent = request.method() === 'POST' ? (request.postDataJSON() as { events: { id: string }[] }).events : []
      this.calls.push({ method: request.method(), ok: allowed, count: sent.length })
      if (!allowed) return route.fulfill({ status: 401, headers, json: { error: 'unauthorized' } })
      if (request.method() === 'POST') {
        const fresh = sent.filter((e) => !this.rows.some((r) => r.id === e.id))
        this.rows.push(...fresh)
        return route.fulfill({ headers, json: { added: fresh.length } })
      }
      const after = Number(new URL(request.url()).searchParams.get('after'))
      return route.fulfill({ headers, json: { events: this.rows.slice(after, after + 50), next: Math.min(this.rows.length, after + 50), more: this.rows.length > after + 50 } })
    })
    return this
  }
}

/** Already logged in when the page opens. */
export const loggedIn = (page: Page, password = PASSWORD) => page.addInitScript((p) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('set')) { localStorage.setItem('life_token', p); sessionStorage.setItem('set', '1') } }, password)

export async function typePassword(page: Page, password = PASSWORD) {
  await page.getByLabel('Your lifefolders password').fill(password)
  await page.getByRole('dialog').getByRole('button', { name: 'Log in', exact: true }).click()
}
