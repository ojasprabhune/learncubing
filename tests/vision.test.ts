// The webcam tracker against made-up webcam films: a cube in two hands, a cluttered room,
// grain, blur, glare and wobbly fingers. Each film is drawn from the cube rules and seeded,
// so the results are the same every run.

import { describe, expect, it } from 'vitest'
import type { Move } from '../src/cube/cube.ts'
import { calibrate, follow } from './vision/person.ts'

const SETUP = 'R2 U R2 U R2 U2 B L B\' R2 B L\' B\''.split(' ') as Move[]

describe('webcam tracker', () => {
  const learned = calibrate(5, 0.3)

  it('learns the six colors from four holds of a solved cube, in a few seconds', () => {
    expect(learned.ok).toBe(true)
    expect(learned.seconds).toBeLessThan(10)
    expect(learned.alike).toBeNull()
  })

  it('follows a whole setup without advancing early or crying wrong', () => {
    const trial = follow(SETUP, 7, 0.2, learned.palette, 0)
    expect(trial.log).toEqual([])
    expect(trial.finished).toBe(true)
    expect(trial.falseSteps).toBe(0)
    expect(trial.falseAlarms).toBe(0)
  })

  it('catches turns made the wrong way, and carries on once they are undone', () => {
    const trial = follow(SETUP, 6, 0.2, learned.palette, 0.25)
    expect(trial.mistakes).toBeGreaterThan(0)
    expect(trial.caught).toBe(trial.mistakes)
    expect(trial.finished).toBe(true)
    expect(trial.falseAlarms).toBe(0)
  })

  it('still follows in dim, grainy light with a color cast', () => {
    const trial = follow(SETUP, 8, 0.6, calibrate(8, 0.6).palette, 0)
    expect(trial.finished).toBe(true)
    expect(trial.falseAlarms).toBe(0)
  })

  it('moves on within a third of a second of a turn, using well under a frame of time', () => {
    const trial = follow(SETUP, 9, 0.2, learned.palette, 0)
    const sorted = [...trial.delays].sort((a, b) => a - b)
    expect(sorted).toHaveLength(SETUP.length)
    expect(sorted[Math.floor(sorted.length / 2)]).toBeLessThanOrEqual(0.3)
    expect(trial.work).toBeLessThan(30)
  })
})
