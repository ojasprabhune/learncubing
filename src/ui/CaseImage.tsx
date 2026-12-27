import { memo } from 'react'
import { faceAt, SLOTS, type State, type Vec } from '../cube/cube.ts'
import type { CubeCase } from '../data/index.ts'
import { COLORS, MUTED } from '../view/colors.ts'
import { caseState, stickersFor } from '../view/mask.ts'

const color = (state: State, slot: number, only?: Set<number>) => (!only || only.has(state[slot]) ? COLORS[faceAt(state, slot)] : MUTED)

/** Last layer from above, with the side stickers as thin bars. */
function TopView({ state, only }: { state: State; only?: Set<number> }) {
  const c = 26
  const gap = 2
  const o = 9
  const at = (i: number) => o + 2 + i * (c + gap)
  return (
    <svg viewBox="0 0 106 106" aria-hidden="true">
      {SLOTS.map((s, i) => {
        if (s.pos[1] !== 1) return null
        const x = s.pos[0] + 1
        const z = s.pos[2] + 1
        const fill = color(state, i, only)
        if (s.face === 'U') return <rect key={i} x={at(x)} y={at(z)} width={c} height={c} rx={2.5} fill={fill} />
        if (s.face === 'F') return <rect key={i} x={at(x) + 1} y={at(3) + 1} width={c - 2} height={6} rx={1.5} fill={fill} />
        if (s.face === 'B') return <rect key={i} x={at(x) + 1} y={2} width={c - 2} height={6} rx={1.5} fill={fill} />
        if (s.face === 'L') return <rect key={i} x={2} y={at(z) + 1} width={6} height={c - 2} rx={1.5} fill={fill} />
        return <rect key={i} x={at(3) + 1} y={at(z) + 1} width={6} height={c - 2} rx={1.5} fill={fill} />
      })}
    </svg>
  )
}

const TURN = 0.7
const TILT = 0.58
const project = ([x, y, z]: Vec): [number, number] => [
  50 + 21.5 * (x * Math.cos(TURN) - z * Math.sin(TURN)),
  50 - 21.5 * (-x * Math.sin(TURN) * Math.sin(TILT) + y * Math.cos(TILT) - z * Math.cos(TURN) * Math.sin(TILT)),
]

/** Three visible sides, from the same corner as the 3D cube. */
function CornerView({ state, only }: { state: State; only?: Set<number> }) {
  return (
    <svg viewBox="4 4 92 92" aria-hidden="true">
      {SLOTS.map((s, i) => {
        if (!'UFR'.includes(s.face)) return null
        const flat = ([0, 1, 2] as const).filter((k) => s.normal[k] === 0)
        const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
          const p: [number, number, number] = [s.pos[0] + s.normal[0] / 2, s.pos[1] + s.normal[1] / 2, s.pos[2] + s.normal[2] / 2]
          p[flat[0]] += a * 0.445
          p[flat[1]] += b * 0.445
          return project(p).map((v) => v.toFixed(1)).join()
        })
        const fill = color(state, i, only)
        return <polygon key={i} points={pts.join(' ')} fill={fill} stroke={fill} strokeWidth={0.8} strokeLinejoin="round" />
      })}
    </svg>
  )
}

export const CaseImage = memo(function CaseImage({ c }: { c: CubeCase }) {
  const state = caseState(c)
  const only = stickersFor(c, state)
  return c.set === 'pll' || c.set === 'oll' || c.set === 'coll' ? <TopView state={state} only={only} /> : <CornerView state={state} only={only} />
})
