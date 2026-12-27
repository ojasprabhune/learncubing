import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: '/learncubing/',
  plugins: [react()],
  worker: { format: 'es' },
  // Listed so the dev server doesn't find them halfway through a first load and reload the page.
  optimizeDeps: { include: ['react', 'react-dom/client', 'react/jsx-dev-runtime', 'three', 'three/addons/geometries/RoundedBoxGeometry.js', 'ts-fsrs'] },
  build: { target: 'es2022' },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 120_000 },
})
