// Works out the best setup for every single-case problem and writes them to
// src/data/setups.json. Run "npm run setups" after changing any algorithm; it
// only redoes cases whose algorithm changed. Splits the work across processes.
import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { F2L_SLOTS } from '../src/cube/cases.ts'
import { ALL_CASES } from '../src/data/index.ts'
import { algFor, layOut, packMoves, setupFor, tableKey, type Part } from '../src/problems/problem.ts'

const OUT = new URL('../src/data/setups.json', import.meta.url)
const parts: Part[] = ALL_CASES.flatMap((c) => (c.slots ? F2L_SLOTS.map((slot) => ({ caseId: c.id, slot })) : [{ caseId: c.id }]))

interface Saved { algs: Record<string, string>; setups: Record<string, string[]> }
const old: Saved = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { algs: {}, setups: {} }
const todo = parts.filter((p) => old.algs[tableKey(p)] !== algFor(p).join(' '))

const [share, of, file] = process.argv.slice(2)
if (share) {
  const setups: Record<string, string[]> = {}
  todo.forEach((part, i) => {
    if (i % Number(of) !== Number(share)) return
    setups[tableKey(part)] = Array.from({ length: 16 }, (_, n) => {
      const seed = `${tableKey(part)}/${n}`
      const laid = layOut({ seed, parts: [part] }, [n >> 2, n & 3])
      return packMoves(setupFor(laid.steps[0].start, laid.steps, seed, 500_000))
    })
  })
  writeFileSync(file, JSON.stringify(setups))
} else {
  const n = Math.max(1, Math.min(todo.length, availableParallelism() - 3))
  const dir = mkdtempSync(join(tmpdir(), 'setups-'))
  const files = Array.from({ length: n }, (_, i) => join(dir, `${i}.json`))
  await Promise.all(files.map((f, i) => promisify(execFile)(process.execPath, [process.argv[1], String(i), String(n), f])))
  const fresh = Object.assign({}, old.setups, ...files.map((f) => JSON.parse(readFileSync(f, 'utf8'))))
  rmSync(dir, { recursive: true })
  const rows = (of: (p: Part) => unknown) => parts.map((p) => `    ${JSON.stringify(tableKey(p))}: ${JSON.stringify(of(p))}`).join(',\n')
  writeFileSync(OUT, `{\n  "algs": {\n${rows((p) => algFor(p).join(' '))}\n  },\n  "setups": {\n${rows((p) => fresh[tableKey(p)])}\n  }\n}\n`)
  console.log(`${todo.length} of ${parts.length} redone`)
}
