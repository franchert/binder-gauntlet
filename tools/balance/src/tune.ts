// npm run balance:tune [-- --n 800 --peaks 80 --iters 20 --target 4 --candidates 3 --max-drift 4 --seed tune --write]
//
// Automated tribe balance on the same objective as the head-to-head gate (balance.ts): greedy
// hill-climb on card attack/health (abilities are never touched).
//  1. Play every tribe's committed bot (fixed seeds → common random numbers between proposals), take
//     its top-quartile boards per checkpoint, and fight every tribe pair's peak boards.
//  2. Take the worst cell (tribe × checkpoint) by |field win rate − 50%|. Nerf the tribe if above,
//     buff it if below.
//  3. Candidate cards = that tribe's cards that can appear by that turn, ranked by how often they
//     sit on its peak boards there (the cards that make the tribe peak).
//  4. Try ±1 attack or health per candidate (keeping its attack:health shape, inside the static
//     budget); accept the first that lowers the loss Σ (field − 50)² + Σ (matchup − 65)²₊, in
//     percentage points. Stop when every cell is within --target points, or no move improves.
// Afterwards: npm run ghosts:build, then npm run balance on a fresh seed (the tuner's seeds are
// overfit). --write patches packages/content/src/*.ts; without it this is a dry run.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BUDGET_TOLERANCE, cardValue, TIER_BUDGET } from '@bg/engine'
import { ACTIVE_TRIBES, ALL_CARDS, CONTENT, CONTENT_VERSION } from '@bg/content'
import { argFlag, argNum, argStr } from './args'
import { EvalPool } from './pool'
import { CHECKPOINTS, counterFor, loadBundle, type StatOverrides } from './tribeEval'

const N = argNum('n', 800)
const PEAKS = argNum('peaks', 80)
const ITERS = argNum('iters', 20)
/** percentage points from a 50% field win rate */
const TARGET = argNum('target', 4)
/** matchups above this win rate add to the loss (designed counters from COUNTER_SOFT) */
const MATCHUP_SOFT = 0.65
const COUNTER_SOFT = 0.7
const CANDIDATES = argNum('candidates', 3)
const MAX_DRIFT = argNum('max-drift', 4)
const SEED = argStr('seed', 'tune')
const WRITE = argFlag('write')

/** highest card tier that realistically appears by each checkpoint */
const TIER_CAP: Record<number, number> = { 5: 3, 10: 5, 15: 6, 20: 6 }

const bundle = loadBundle()
if (bundle.contentVersion !== CONTENT_VERSION) {
  console.warn(`note: yardstick ghosts.json is content ${bundle.contentVersion} (current ${CONTENT_VERSION}); fine for relative tuning.`)
}
const original = new Map(ALL_CARDS.map((c) => [c.id, [c.attack, c.health] as [number, number]]))
const cardById = new Map(ALL_CARDS.map((c) => [c.id, c]))

const pool = new EvalPool()
const t0 = performance.now()
const secs = () => `${((performance.now() - t0) / 1000).toFixed(0)}s`
const signed = (x: number) => `${x >= 0 ? '+' : ''}${x.toFixed(1)}`

interface Score {
  /** offsets[tribe][t] = field win rate − 50, in percentage points */
  table: { offsets: Record<string, Record<number, number>> }
  loss: number
  /** tribe → checkpoint → card id → appearances on top-quartile boards (gilded counts double) */
  presence: Record<string, Record<number, Map<string, number>>>
}

async function score(overrides: StatOverrides): Promise<Score> {
  const results = await pool.evaluateTribes(ACTIVE_TRIBES, N, SEED, overrides, { quick: true })
  const h2h = await pool.headToHead(results, PEAKS, SEED, overrides)
  const offsets: Score['table']['offsets'] = {}
  let loss = 0
  for (const tribe of ACTIVE_TRIBES) {
    offsets[tribe] = {}
    for (const t of CHECKPOINTS) {
      offsets[tribe][t] = (h2h.field[tribe][t] - 0.5) * 100
      loss += offsets[tribe][t] ** 2
      for (const other of ACTIVE_TRIBES) {
        const w = other === tribe ? 0 : h2h.pair[t][tribe][other]
        const soft = counterFor(tribe, other) ? COUNTER_SOFT : MATCHUP_SOFT
        if (w > soft) loss += ((w - soft) * 100) ** 2
      }
    }
  }
  const table = { offsets }
  const presence: Score['presence'] = {}
  for (const r of results) {
    presence[r.tribe] = {}
    for (const t of CHECKPOINTS) {
      const boards = r.boards.filter((b) => b.turn === t).sort((a, b) => b.rating - a.rating)
      const top = boards.slice(0, Math.ceil(boards.length / 4))
      const counts = new Map<string, number>()
      for (const b of top) for (const u of b.board) if (u) counts.set(u[0], (counts.get(u[0]) ?? 0) + (u[4] ? 2 : 1))
      presence[r.tribe][t] = counts
    }
  }
  return { table, loss, presence }
}

function printTable(s: Score) {
  for (const tribe of ACTIVE_TRIBES) {
    const cells = CHECKPOINTS.map((t) => {
      const off = s.table.offsets[tribe][t]
      return `${Math.abs(off) > TARGET ? '✗' : ' '}T${t} ${signed(off)}`.padStart(11)
    })
    console.log(`  ${tribe.padEnd(10)}${cells.join('')}`)
  }
  console.log(`  loss ${Math.round(s.loss)}  (${secs()})`)
}

const stats = (ov: StatOverrides, id: string): [number, number] => ov[id] ?? original.get(id)!
const drift = (id: string, a: number, h: number) => {
  const [oa, oh] = original.get(id)!
  return Math.abs(a - oa) + Math.abs(h - oh)
}

/** ±1 on the stat that keeps the card closest to its printed attack:health shape. */
function tweak(ov: StatOverrides, id: string, dir: 1 | -1): [number, number] | null {
  const [a, h] = stats(ov, id)
  const [oa, oh] = original.get(id)!
  const attackHeavy = a / h >= oa / oh
  let next: [number, number]
  if (dir < 0) next = attackHeavy && a > 1 ? [a - 1, h] : h > 1 ? [a, h - 1] : a > 1 ? [a - 1, h] : [a, h]
  else next = attackHeavy ? [a, h + 1] : [a + 1, h]
  if (next[0] === a && next[1] === h) return null
  if (drift(id, next[0], next[1]) > MAX_DRIFT) return null
  // stay inside the static cost budget, so `cards:audit` and the tuner never disagree
  const card = cardById.get(id)!
  const ratio = cardValue({ ...card, attack: next[0], health: next[1] }, CONTENT) / TIER_BUDGET[card.tier]
  if (Math.abs(ratio - 1) > BUDGET_TOLERANCE) return null
  return next
}

/** rejected move label → iteration it was rejected in; skipped for TABU iterations */
const rejectedAt = new Map<string, number>()
const TABU = 4

let current: StatOverrides = {}
console.log(`Tuning ${ACTIVE_TRIBES.length} tribes on head-to-head, n=${N} runs, ${PEAKS} peaks, target 50±${TARGET}%, ${pool.size} workers`)
let base = await score(current)
console.log('start:')
printTable(base)

for (let iter = 1; iter <= ITERS; iter += 1) {
  const cells = ACTIVE_TRIBES.flatMap((tribe) => CHECKPOINTS.map((t) => ({ tribe, t, off: base.table.offsets[tribe][t] })))
    .sort((a, b) => Math.abs(b.off) - Math.abs(a.off))
  if (Math.abs(cells[0].off) <= TARGET) {
    console.log(`\nAll cells within ±${TARGET}.`)
    break
  }
  let accepted = false
  for (const cell of cells.slice(0, 3)) {
    if (Math.abs(cell.off) <= TARGET) break
    const dir: 1 | -1 = cell.off > 0 ? -1 : 1
    const counts = base.presence[cell.tribe][cell.t]
    const singles = ALL_CARDS.filter((c) => c.tribe === cell.tribe && !c.token && c.tier <= TIER_CAP[cell.t])
      .map((c) => ({ id: c.id, n: counts.get(c.id) ?? 0, next: tweak(current, c.id, dir) }))
      .filter((c) => c.next && c.n > 0)
      .sort((a, b) => b.n - a.n)
    const describe = (id: string, next: [number, number]) => {
      const [a, h] = stats(current, id)
      return `${cardById.get(id)!.name} ${a}/${h}→${next[0]}/${next[1]}`
    }
    // Far-off cells first try a group move (the 3 most-present cards at once): one ±1 rarely moves
    // a tribe more than ~20 points, so big gaps would otherwise take dozens of iterations.
    const candidates: { label: string; changes: StatOverrides }[] = []
    if (Math.abs(cell.off) > 3 * TARGET && singles.length >= 2) {
      const group = singles.slice(0, 3)
      candidates.push({
        label: group.map((g) => describe(g.id, g.next!)).join(', '),
        changes: Object.fromEntries(group.map((g) => [g.id, g.next!])),
      })
    }
    for (const c of singles.slice(0, CANDIDATES)) candidates.push({ label: describe(c.id, c.next!), changes: { [c.id]: c.next! } })
    for (const cand of candidates) {
      const label = cand.label
      // a move rejected recently is skipped: other tribes' changes rarely flip its verdict
      if (iter - (rejectedAt.get(label) ?? -Infinity) <= TABU) continue
      const trial = { ...current, ...cand.changes }
      const s = await score(trial)
      if (s.loss < base.loss) {
        console.log(`\n#${iter} ${cell.tribe} T${cell.t} ${signed(cell.off)}: ${label}  ✓ loss ${Math.round(base.loss)}→${Math.round(s.loss)}`)
        current = trial
        base = s
        printTable(base)
        accepted = true
        break
      }
      rejectedAt.set(label, iter)
      console.log(`#${iter} ${cell.tribe} T${cell.t} ${signed(cell.off)}: ${label}  ✗ loss ${Math.round(s.loss)} (${secs()})`)
    }
    if (accepted) break
  }
  if (!accepted) {
    console.log('\nNo candidate move lowers the loss; stopping.')
    break
  }
}
await pool.close()

const changed = Object.entries(current).filter(([id, [a, h]]) => {
  const [oa, oh] = original.get(id)!
  return a !== oa || h !== oh
})
console.log(`\nProposed changes (${changed.length}):`)
for (const [id, [a, h]] of changed) {
  const c = cardById.get(id)!
  console.log(`  ${c.tribe.padEnd(9)} T${c.tier} ${c.name.padEnd(18)} ${c.attack}/${c.health} → ${a}/${h}`)
}

if (WRITE && changed.length) {
  const here = dirname(fileURLToPath(import.meta.url))
  const dir = resolve(here, '../../../packages/content/src')
  const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && f !== 'index.ts')
  for (const [id, [a, h]] of changed) {
    const file = files.find((f) => readFileSync(resolve(dir, f), 'utf8').includes(`id: '${id}'`))
    if (!file) throw new Error(`source for ${id} not found`)
    const path = resolve(dir, file)
    const src = readFileSync(path, 'utf8')
    const re = new RegExp(`(id: '${id}'[^\\n]*?attack: )\\d+(, health: )\\d+`)
    if (!re.test(src)) throw new Error(`could not patch ${id} in ${file}`)
    writeFileSync(path, src.replace(re, `$1${a}$2${h}`))
  }
  console.log(`\nWrote ${changed.length} stat changes. Next: npm run ghosts:build -- --seeds 40 && npm run balance -- --seed <fresh>`)
} else if (changed.length) {
  console.log('\nDry run: re-run with --write to apply.')
}
