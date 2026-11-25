// npm run balance [-- --n 1200 --peaks 100 --field-tol 10 --matchup-max 70 --seed bal]
// Tribe gate (docs/design.md §2, §7): "no tribe at its best overwhelms another".
// For each committed bot, plays n runs and takes its top-quartile boards at turns 5/10/15/20 (its peak).
// Each tribe's peaks fight every other tribe's peaks at the same turn (each pairing twice, once per
// side). PASS when, at every checkpoint, every tribe's mean win rate vs the field is within
// 50% ± field-tol and no single matchup exceeds matchup-max. Designed counters (ACCEPTED_COUNTERS in
// tribeEval.ts) may reach COUNTER_MAX; the report lists them with their reason.
// The rating-ladder offsets are printed for information only: they shift by ~100 points when the
// ladder's reference boards are rebuilt (non-transitive matchups), so they can't gate.
// Requires packages/content/generated/ghosts.json (npm run ghosts:build). Runs on a worker pool.

import { decodeBundle, RUN_TURNS } from '@bg/engine'
import { ACTIVE_TRIBES, CONTENT, CONTENT_VERSION } from '@bg/content'
import { argFlag, argNum, argStr } from './args'
import { EvalPool } from './pool'
import { ACCEPTED_COUNTERS, CHECKPOINTS, COUNTER_MAX, counterFor, gateTable, loadBundle } from './tribeEval'

const N = argNum('n', 1200)
const PEAKS = argNum('peaks', 100)
const FIELD_TOL = argNum('field-tol', 10) / 100
const MATCHUP_MAX = argNum('matchup-max', 70) / 100
const SEED = argStr('seed', 'bal')

const bundle = loadBundle()
if (bundle.contentVersion !== CONTENT_VERSION) {
  console.error(`ghosts.json is for content ${bundle.contentVersion}, current is ${CONTENT_VERSION}. Run npm run ghosts:build.`)
  process.exit(2)
}
const { model, ghosts } = decodeBundle(bundle)
const t0 = performance.now()
const secs = () => `${((performance.now() - t0) / 1000).toFixed(1)}s`
const pct = (x: number) => `${Math.round(x * 100)}%`
const signed = (x: number) => `${x >= 0 ? '+' : ''}${Math.round(x)}`

const pool = new EvalPool()
// ratings only pick each tribe's top quartile, so the quick rating suffices (--full-rating for precise ladder info)
const results = await pool.evaluateTribes(ACTIVE_TRIBES, N, SEED, {}, { quick: !argFlag('full-rating') })
console.log(`Played + rated ${ACTIVE_TRIBES.length} tribes × ${N} runs on ${pool.size} workers (${secs()})`)
const h2h = await pool.headToHead(results, PEAKS, SEED, {})
await pool.close()
console.log(`Head-to-head: ${PEAKS} peak boards per tribe per checkpoint, every pairing both sides (${secs()})\n`)

// ---- gate: field win rate ----
let failed = false
console.log(`Peak boards' mean win rate vs the other tribes (gate ${pct(0.5 - FIELD_TOL)}–${pct(0.5 + FIELD_TOL)})`)
console.log('tribe      ' + CHECKPOINTS.map((t) => `T${t}`.padStart(8)).join(''))
for (const tribe of ACTIVE_TRIBES) {
  const cells = CHECKPOINTS.map((t) => {
    const f = h2h.field[tribe][t]
    const bad = Math.abs(f - 0.5) > FIELD_TOL
    if (bad) failed = true
    return `${bad ? '✗' : ' '}${pct(f)}`.padStart(8)
  })
  console.log(tribe.padEnd(11) + cells.join(''))
}

// ---- gate: no lopsided matchup ----
for (const t of CHECKPOINTS) {
  console.log(`\nT${t} matchups (row win % vs column; ✗ above ${pct(MATCHUP_MAX)}, designed counters † up to ${pct(COUNTER_MAX)}):`)
  console.log('           ' + ACTIVE_TRIBES.map((tr) => tr.slice(0, 8).padStart(10)).join(''))
  for (const a of ACTIVE_TRIBES) {
    const row = ACTIVE_TRIBES.map((b) => {
      if (a === b) return '—'.padStart(10)
      const w = h2h.pair[t][a][b]
      const counter = counterFor(a, b)
      const bad = w > (counter ? COUNTER_MAX : MATCHUP_MAX)
      if (bad) failed = true
      const accepted = !bad && !!counter && w > MATCHUP_MAX
      return `${bad ? '✗' : accepted ? '†' : ''}${pct(w)}`.padStart(10)
    })
    console.log(a.padEnd(11) + row.join(''))
  }
}

// ---- designed counters: the reason behind lopsided-by-design matchups ----
console.log(`\nDesigned counters (winner's rate per checkpoint; above ${pct(MATCHUP_MAX)} is accepted up to ${pct(COUNTER_MAX)}):`)
for (const c of ACCEPTED_COUNTERS) {
  const rates = CHECKPOINTS.map((t) => {
    const w = h2h.pair[t][c.winner][c.loser]
    const mark = w > COUNTER_MAX ? '✗' : w > MATCHUP_MAX ? '†' : ' '
    return `${mark}${pct(w)}`.padStart(7)
  })
  const accepted = CHECKPOINTS.filter((t) => {
    const w = h2h.pair[t][c.winner][c.loser]
    return w > MATCHUP_MAX && w <= COUNTER_MAX
  })
  const note = accepted.length ? `  accepted at ${accepted.map((t) => `T${t}`).join('/')}: ${c.reason}` : `  (${c.reason})`
  console.log(`  ${c.winner.padEnd(9)} ▶ ${c.loser.padEnd(9)}${rates.join('')}${note}`)
}

// ---- info: rating-ladder offsets ----
const table = gateTable(results, model.par)
console.log('\nInfo — rating ladder: top-quartile mean offset from cross-tribe mean; [median vs par]')
for (const r of results) {
  console.log(r.tribe.padEnd(11) + CHECKPOINTS.map((t) => `${signed(table.offsets[r.tribe][t])} [${signed(table.medians[r.tribe][t])}]`.padStart(16)).join(''))
}

// ---- info: card outliers (mean board offset of ghost boards containing each card) ----
const OUTLIER_FROM = 6
console.log(`\nInfo — card outliers (mean ghost-board offset vs par with the card on board; turns ${OUTLIER_FROM}–${RUN_TURNS}):`)
const withCard = new Map<string, number[]>()
for (const g of ghosts.filter((x) => x.turn >= OUTLIER_FROM)) {
  const offset = g.rating - model.par[g.turn - 1]
  for (const id of new Set(g.board.filter(Boolean).map((u) => u!.cardId))) {
    const arr = withCard.get(id) ?? []
    arr.push(offset)
    withCard.set(id, arr)
  }
}
const rows = [...withCard.entries()]
  .filter(([id, xs]) => xs.length >= 15 && !CONTENT.cards[id].token)
  .map(([id, xs]) => ({ id, n: xs.length, mean: xs.reduce((a, b) => a + b, 0) / xs.length }))
  .sort((a, b) => b.mean - a.mean)
const show = (r: (typeof rows)[number]) =>
  `  ${CONTENT.cards[r.id].name.padEnd(18)} ${CONTENT.cards[r.id].tribe.padEnd(9)} T${CONTENT.cards[r.id].tier}  ${signed(r.mean)}  (n=${r.n})`
console.log(' strongest:')
rows.slice(0, 6).forEach((r) => console.log(show(r)))
console.log(' weakest:')
rows.slice(-6).forEach((r) => console.log(show(r)))

console.log(`\n${failed ? 'FAIL' : 'PASS'}: head-to-head gate, field ${pct(0.5 - FIELD_TOL)}–${pct(0.5 + FIELD_TOL)}, matchups ≤ ${pct(MATCHUP_MAX)}, designed counters ≤ ${pct(COUNTER_MAX)} (${secs()})`)
process.exit(failed ? 1 : 0)
