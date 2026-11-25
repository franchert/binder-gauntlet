// npm run ghosts:build [-- --seeds 50 --anchor-fights 30]
// 1. Plays bot runs for every policy.
// 2. Picks 7 anchors per turn (quantiles of static board value) and fits them on a round-robin.
// 3. Rates every bot board against the anchors; par = median BR per turn.
// 4. Calibrates: stretches the scale so predicted win rates match simulated ones, re-pins T1 par = 1000,
//    then validates on a fresh sample and by re-rating boards against the final anchors.
// 5. Writes packages/content/generated/ghosts.json.

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  botPolicies,
  createRng,
  encodeBoard,
  fitRatings,
  playBotRun,
  BR_BASE,
  RUN_TURNS,
  playMatch,
  rateBoard,
  unitValue,
  winProb,
  type Anchor,
  type Board,
  type GhostBundle,
  type PairResult,
  type RatingModel,
} from '@bg/engine'
import { ACTIVE_TRIBES, CONTENT, CONTENT_VERSION } from '@bg/content'
import { argNum } from './args'

const SEEDS = argNum('seeds', 50)
const ANCHOR_FIGHTS = argNum('anchor-fights', 30)
const TURNS = RUN_TURNS
const QUANTILES = [0.02, 0.1, 0.25, 0.5, 0.75, 0.9, 0.98]

const here = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(here, '../../../packages/content/generated/ghosts.json')

const t0 = performance.now()
const lap = (label: string) => console.log(`  ${label} (${((performance.now() - t0) / 1000).toFixed(1)}s)`)

// 1. bot runs
const policies = botPolicies(ACTIVE_TRIBES)
type Rec = { id: string; turn: number; board: Board; policy: string }
const records: Rec[] = []
for (const policy of policies) {
  for (let s = 0; s < SEEDS; s += 1) {
    const run = playBotRun(CONTENT, policy, `g${s}`)
    run.boards.forEach((board, i) => records.push({ id: `${policy.id}:${s}:${i + 1}`, turn: i + 1, board, policy: policy.id }))
  }
}
lap(`${records.length} bot boards from ${policies.length} policies × ${SEEDS} seeds`)

// 2. anchors
const staticValue = (b: Board) => b.reduce((sum, u) => sum + (u ? unitValue(u, CONTENT) : 0), 0)
const anchors: Anchor[] = []
for (let turn = 1; turn <= TURNS; turn += 1) {
  const pool = records.filter((r) => r.turn === turn && r.board.some(Boolean)).sort((a, b) => staticValue(a.board) - staticValue(b.board))
  const picked = new Set<number>()
  for (const q of QUANTILES) picked.add(Math.min(pool.length - 1, Math.floor(q * pool.length)))
  for (const idx of picked) anchors.push({ id: `anchor:${pool[idx].id}`, turn, board: pool[idx].board, rating: 0 })
}
const rng = createRng(`ghosts:${CONTENT_VERSION}`)
const results: PairResult[] = []
for (let i = 0; i < anchors.length; i += 1) {
  for (let j = i + 1; j < anchors.length; j += 1) {
    results.push({ i, j, n: ANCHOR_FIGHTS, score: playMatch(anchors[i].board, anchors[j].board, ANCHOR_FIGHTS, CONTENT, rng) })
  }
}
const pinGroup = anchors.map((a, k) => (a.turn === 1 ? k : -1)).filter((k) => k >= 0)
const fitted = fitRatings(anchors.length, results, pinGroup)
anchors.forEach((a, k) => (a.rating = Math.round(fitted[k])))
lap(`${anchors.length} anchors fitted on ${results.length} pairings`)

// 3. rate all boards
const provisional: RatingModel = { contentVersion: CONTENT_VERSION, anchors, par: [] }
for (let turn = 1; turn <= TURNS; turn += 1) {
  const rs = anchors.filter((a) => a.turn === turn).map((a) => a.rating).sort((a, b) => a - b)
  provisional.par.push(rs[Math.floor(rs.length / 2)])
}
const rated = records
  .filter((r) => r.board.some(Boolean))
  .map((r) => ({ ...r, rating: rateBoard(provisional, r.board, r.turn, CONTENT, rng) }))
lap(`${rated.length} boards rated`)

// 4. calibration: fit a stretch factor k so winProb(k·gap) matches simulated results
type Pair = { hi: (typeof rated)[number]; lo: (typeof rated)[number]; score: number }
function samplePairs(count: number, n: number): Pair[] {
  const out: Pair[] = []
  for (let k = 0; k < count; k += 1) {
    const turn = 1 + (k % TURNS)
    const pool = rated.filter((r) => r.turn === turn)
    const a = rng.pick(pool)!
    const b = rng.pick(pool)!
    if (a === b) continue
    const [hi, lo] = a.rating >= b.rating ? [a, b] : [b, a]
    out.push({ hi, lo, score: playMatch(hi.board, lo.board, n, CONTENT, rng) / n })
  }
  return out
}
const fitPairs = samplePairs(900, 20)
const logLoss = (k: number) =>
  fitPairs.reduce((sum, p) => {
    const q = Math.min(0.999, Math.max(0.001, winProb(k * p.hi.rating, k * p.lo.rating)))
    return sum - (p.score * Math.log(q) + (1 - p.score) * Math.log(1 - q))
  }, 0)
let stretch = 1
let best = Infinity
for (let k = 0.5; k <= 5; k += 0.05) {
  const l = logLoss(k)
  if (l < best) {
    best = l
    stretch = k
  }
}
const rawPar1 = (() => {
  const rs = rated.filter((r) => r.turn === 1).map((r) => r.rating).sort((a, b) => a - b)
  return rs[Math.floor(rs.length / 2)]
})()
const transform = (r: number) => Math.round(BR_BASE + stretch * (r - rawPar1))
for (const a of anchors) a.rating = transform(a.rating)
for (const r of rated) r.rating = transform(r.rating)
lap(`calibrated: stretch ×${stretch.toFixed(2)}, T1 par pinned to ${BR_BASE}`)

const par: number[] = []
for (let turn = 1; turn <= TURNS; turn += 1) {
  const rs = rated.filter((r) => r.turn === turn).map((r) => r.rating).sort((a, b) => a - b)
  par.push(rs[Math.floor(rs.length / 2)])
}

console.log('\nPar curve (median bot BR by turn):')
console.log('  ' + par.map((p, i) => `T${i + 1}:${p}`).join('  '))

console.log('\nCalibration on a fresh sample (higher-rated board vs lower, same turn):')
const buckets = new Map<number, { pred: number; actual: number; n: number }>()
for (const p of samplePairs(600, 20)) {
  const bucket = Math.min(400, Math.round((p.hi.rating - p.lo.rating) / 100) * 100)
  const e = buckets.get(bucket) ?? { pred: 0, actual: 0, n: 0 }
  e.pred += winProb(p.hi.rating, p.lo.rating)
  e.actual += p.score
  e.n += 1
  buckets.set(bucket, e)
}
for (const [gap, e] of [...buckets.entries()].sort((a, b) => a[0] - b[0])) {
  console.log(`  gap ~${String(gap).padStart(3)}: predicted ${((e.pred / e.n) * 100).toFixed(0)}%  actual ${((e.actual / e.n) * 100).toFixed(0)}%  (${e.n} pairs)`)
}

// consistency: boards re-rated against the final (stretched) anchors land near their stored rating
const finalModel: RatingModel = { contentVersion: CONTENT_VERSION, anchors, par }
const sample = rng.shuffle(rated).slice(0, 120)
const diffs = sample.map((r) => rateBoard(finalModel, r.board, r.turn, CONTENT, rng) - r.rating)
const bias = diffs.reduce((a, b) => a + b, 0) / diffs.length
const mae = diffs.reduce((a, b) => a + Math.abs(b), 0) / diffs.length
console.log(`\nRe-rating check (${sample.length} boards vs final anchors): bias ${bias.toFixed(0)}, mean abs error ${mae.toFixed(0)}`)

// 5. write bundle
const bundle: GhostBundle = {
  contentVersion: CONTENT_VERSION,
  generatedAt: new Date().toISOString(),
  par,
  anchors: anchors.map((a) => ({ id: a.id, turn: a.turn, rating: a.rating, board: encodeBoard(a.board) })),
  ghosts: rated.map((r) => ({ id: r.id, turn: r.turn, rating: r.rating, board: encodeBoard(r.board) })),
}
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(bundle))
lap(`wrote ${OUT}`)
