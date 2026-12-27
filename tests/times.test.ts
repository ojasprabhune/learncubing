import { expect, it, vi } from 'vitest'
vi.stubGlobal('matchMedia', () => ({ matches: false }))
const { seconds } = await import('../src/ui/bits.tsx')

it('cuts times to the hundredth, the same way with or without a penalty', () => {
  for (let ms = 0; ms < 20_000; ms++) {
    const text = seconds(ms)
    expect(text).toBe(`${Math.floor(ms / 1000)}.${String(Math.floor((ms % 1000) / 10)).padStart(2, '0')}`)
    expect(seconds(ms + 2000).slice(-3)).toBe(text.slice(-3))
  }
  expect(seconds(65_432)).toBe('1:05.43')
  expect(seconds(119_999)).toBe('1:59.99')
  expect(seconds(Infinity)).toBe('DNF')
  expect(seconds(null)).toBe('–')
  expect(seconds(12_345, 1)).toBe('12.3')
})
