import { Cube3D } from '../../src/view/Cube3D.ts'
import { applyMove, applyMoves, faceAt, SLOTS, SOLVED, stateBefore, turnOf, rotate } from '../../src/cube/cube.ts'
import { invertAlg, parseAlg } from '../../src/cube/alg.ts'
import { SETS } from '../../src/data/index.ts'

const cube = new Cube3D(document.getElementById('cube')!)
Object.assign(window, { lab: { cube, applyMove, applyMoves, faceAt, SLOTS, SOLVED, stateBefore, turnOf, rotate, invertAlg, parseAlg, SETS } })
