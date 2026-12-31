// Checks the built site, not the dev server. Runs against a local copy of the
// build, or against the real address when LIVE_URL is set.
import { defineConfig } from '@playwright/test'

const live = process.env.LIVE_URL
const port = 5198
export default defineConfig({
  testDir: 'tests/live',
  reporter: 'line',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: { baseURL: live ?? `http://localhost:${port}/learncubing/`, channel: 'chromium', viewport: { width: 1440, height: 900 }, launchOptions: { args: ['--use-angle=metal', '--enable-gpu'] } },
  ...(live ? {} : { webServer: { command: `npx vite preview --port ${port} --strictPort`, port, reuseExistingServer: false } }),
})
