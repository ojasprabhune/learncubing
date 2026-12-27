import { expect, test } from '@playwright/test'
import { SETS } from '../../src/data/index.ts'

declare global { interface Window { lab: any } }

test.beforeEach(async ({ page }) => {
  await page.goto('tests/browser/lab.html')
  await page.waitForFunction(() => window.lab)
})

for (const set of SETS) {
  test(`${set.name}: every algorithm solves the cube on screen`, async ({ page }) => {
    const result = await page.evaluate(async (id) => {
      const { cube, applyMove, faceAt, stateBefore, invertAlg, parseAlg, SETS, SLOTS } = window.lab
      const wrong: string[] = []
      let turns = 0
      let algs = 0
      for (const c of SETS.find((s: any) => s.id === id).cases)
        for (const text of [c.alg, ...Object.values(c.slots ?? {}), ...c.alts] as string[]) {
          const alg = parseAlg(text)
          let state = stateBefore(invertAlg(alg))
          cube.setState(state)
          algs++
          for (const move of alg) {
            await cube.turn(move, 0)
            state = applyMove(state, move)
            turns++
            const seen = cube.readStickers()
            if (!SLOTS.every((_: unknown, i: number) => seen[i] === faceAt(state, i))) { wrong.push(`${c.name} ${text} at ${move}`); break }
          }
          // Solved means each side is one colour, whichever way the cube is facing.
          const end = cube.readStickers()
          for (let f = 0; f < 6; f++) if (new Set(end.slice(f * 9, f * 9 + 9)).size !== 1) { wrong.push(`${c.name} ${text} not solved`); break }
        }
      return { wrong, turns, algs }
    }, set.id)
    expect(result.wrong).toEqual([])
    expect(result.algs).toBeGreaterThanOrEqual(set.cases.length)
    expect(result.turns).toBeGreaterThan(set.cases.length * 3)
  })
}

test('the picture itself shows the right colours', async ({ page }) => {
  const wrong = await page.evaluate(async () => {
    const { cube, faceAt, stateBefore, invertAlg, parseAlg, SETS } = window.lab
    const bad: string[] = []
    const names = ['U', 'R', 'F', 'D', 'L', 'B']
    const hue: Record<string, (r: number, g: number, b: number) => boolean> = {
      U: (r, g, b) => r > 180 && g > 150 && b < 120, D: (r, g, b) => Math.min(r, g, b) > 170,
      F: (r, g, b) => g > r * 1.8 && g > b * 1.2, B: (r, g, b) => b > r * 1.8 && b > g * 1.3,
      R: (r, g, b) => r > 170 && g > 70 && g < r * 0.75 && b < 90, L: (r, g, b) => r > 130 && g < 90 && b < 100,
    }
    for (const set of SETS) for (const c of set.cases.filter((_: unknown, i: number) => i % 4 === 0)) {
      const state = stateBefore(invertAlg(parseAlg(c.alg)))
      cube.setState(state)
      const { url, points } = cube.snapshot()
      const img = new Image()
      img.src = url
      await img.decode()
      const ctx = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')!
      ctx.drawImage(img, 0, 0)
      let n = 0
      points.forEach((p: number[] | null, i: number) => {
        if (!p) return
        n++
        const [r, g, b] = ctx.getImageData(Math.round(p[0]), Math.round(p[1]), 1, 1).data
        const want = faceAt(state, i)
        if (names.filter((x) => hue[x](r, g, b)).join() !== want) bad.push(`${c.name} slot ${i} want ${want} got ${r},${g},${b}`)
      })
      if (n !== 27) bad.push(`${c.name} shows ${n} stickers`)
    }
    return bad.slice(0, 10)
  })
  expect(wrong).toEqual([])
})

test('every arrow points the way the layer then turns', async ({ page }) => {
  const report = await page.evaluate(async () => {
    const { cube, SLOTS, SOLVED, turnOf } = window.lab
    const bad: string[] = []
    const far = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]))
    let n = 0
    for (const base of 'URFDLBrludfbMESxyz') for (const s of ['', "'", '2']) {
      const move = base + s
      cube.setState(SOLVED)
      cube.showArrow(move)
      const { tail, tip } = cube.readArrow()
      const { axis, layers } = turnOf(move)
      const middle = layers.reduce((a: number, b: number) => a + b, 0) / layers.length
      if (Math.abs(tail[axis] - middle) > 0.01 || Math.abs(tip[axis] - middle) > 0.01) bad.push(`${move} arrow is off its layer`)
      // Follow the sticker under the arrow's tail through the real animation.
      const under = SLOTS.map((_: unknown, i: number) => i).filter((i: number) => layers.includes(SLOTS[i].pos[axis]) && SLOTS[i].normal[axis] === 0)
        .sort((a: number, b: number) => far(cube.locate(a), tail) - far(cube.locate(b), tail))[0]
      const start = far(cube.locate(under), tip)
      const landing = cube.turn(move, 90)
      await new Promise((r) => setTimeout(r, 45))
      const mid = far(cube.locate(under), tip)
      await landing
      if (!(mid < start)) bad.push(`${move} starts ${start.toFixed(2)}, midway ${mid.toFixed(2)}`)
      n++
    }
    return { bad, n }
  })
  expect(report.bad).toEqual([])
  expect(report.n).toBe(54)
})

test('looks', async ({ page }) => {
  const shot = async (name: string, move: string | null) => {
    await page.evaluate((m) => {
      const { cube, stateBefore, invertAlg, parseAlg } = window.lab
      cube.setState(stateBefore(invertAlg(parseAlg("R U R' U' R' F R2 U' R' U' R U R' F'"))))
      if (m) cube.showArrow(m)
    }, move)
    await page.waitForTimeout(80)
    await page.locator('#cube').screenshot({ path: `test-results/looks/${name}.png` })
  }
  for (const [n, m] of [['r', 'R'], ['u2', 'U2'], ['l', 'L'], ['f', 'F'], ['d-prime', "D'"], ['b', 'B']] as const) await shot(n, m)
})
