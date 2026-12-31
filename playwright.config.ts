import { defineConfig } from '@playwright/test'

const port = 5199
export default defineConfig({
  testDir: 'tests/browser',
  fullyParallel: true,
  workers: 5,
  timeout: 90_000,
  // Solving a scramble or a setup can take a while when the computer is busy.
  expect: { timeout: 15_000 },
  reporter: 'line',
  use: {
    baseURL: `http://localhost:${port}/learncubing/`,
    channel: 'chromium',
    viewport: { width: 1440, height: 900 },
    launchOptions: { args: ['--use-angle=metal', '--enable-gpu'] },
  },
  webServer: { command: `npx vite --port ${port} --strictPort`, port, reuseExistingServer: false },
})
