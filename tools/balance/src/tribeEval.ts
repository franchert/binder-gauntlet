// Shared tribe evaluation used by `balance` and `balance:tune`: plays committed-bot runs for one
// tribe and rates the boards at the gate checkpoints. Runs inside worker threads (see pool.ts), so
// everything crossing the boundary is plain JSON.

import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  botPolicies,
  decodeBoard,
  playMatch,
  buildContentIndex,
  createRng,
  decodeBundle,
  encodeBoard,
  playBotRun,
  rateBoard,
  type CardDef,
  type ContentIndex,
  type EncodedBoard,
  type GhostBundle,
  type RatingModel,
  type Tribe,
} from '@bg/engine'
import { ALL_CARDS, CONTENT_VERSION } from '@bg/content'

export const CHECKPOINTS = [5, 10, 15, 20]

/**
 * Designed tribe counters (docs/design.md §11): two rock-paper-scissors triangles,
 * Arcanist ▶ Ironclad ▶ Corsair ▶ Arcanist and Wildkin ▶ Restless ▶ Emberkin ▶ Wildkin.
 * The gate lets these pairs reach COUNTER_MAX (instead of the normal matchup cap) and reports
 * the reason; anything above COUNTER_MAX still fails, so a counter can't become an auto-loss.
 */
export interface Counter {
  winner: Tribe
  loser: Tribe
  reason: string
}
export const ACCEPTED_COUNTERS: Counter[] = [
  // Triangle A reasons are from ablation (strip one mechanic, re-fight the same peak boards), 2026-11-25.
  { winner: 'arcanist', loser: 'ironclad', reason: "Storm Weaver's all-enemy pings pop every Ward (Grand Magus, Dispeller help)" },
  { winner: 'ironclad', loser: 'corsair', reason: "Ward (keyword + Overseer's lane grant) soaks Corsair's big single hits" },
  { winner: 'corsair', loser: 'arcanist', reason: "Pirate King's On Kill team buff snowballs through fragile casters; Lunge reaches them" },
  { winner: 'wildkin', loser: 'restless', reason: "Stalker's Banish (and its grant to adjacent Wildkin) stops Rebirth" },
  { winner: 'restless', loser: 'emberkin', reason: "Rebirth outlasts Emberkin's start-of-battle burn; Blight Wisp's Venom ignores buff stacks" },
  { winner: 'emberkin', loser: 'wildkin', reason: 'Ashbringer scorches every unit Wildkin summons mid-battle' },
]
export const COUNTER_MAX = 0.75
export const counterFor = (winner: string, loser: string): Counter | undefined =>
  ACCEPTED_COUNTERS.find((c) => c.winner === winner && c.loser === loser)

const here = dirname(fileURLToPath(import.meta.url))
export const GHOSTS_PATH = resolve(here, '../../../packages/content/generated/ghosts.json')

export function loadBundle(): GhostBundle {
  return JSON.parse(readFileSync(GHOSTS_PATH, 'utf8')) as GhostBundle
}

/** Card stat overrides: id → [attack, health]. */
export type StatOverrides = Record<string, [number, number]>

export function contentWith(overrides: StatOverrides): ContentIndex {
  const cards: CardDef[] = ALL_CARDS.map((c) => (overrides[c.id] ? { ...c, attack: overrides[c.id][0], health: overrides[c.id][1] } : c))
  return buildContentIndex(CONTENT_VERSION, cards)
}

export interface EvalTask {
  tribe: Tribe
  /** run seeds (strings passed to playBotRun) */
  seeds: string[]
  overrides: StatOverrides
  /** prefix for the per-board rating RNG, so ratings are reproducible per board */
  ratingSeed: string
  /** cheaper rating (fewer anchors/fights) — enough to pick each tribe's top boards */
  quick?: boolean
}

export interface RatedBoard {
  turn: number
  rating: number
  board: EncodedBoard
}

export interface EvalResult {
  tribe: Tribe
  boards: RatedBoard[]
}

let cachedModel: RatingModel | null = null
const model = () => (cachedModel ??= decodeBundle(loadBundle()).model)

export function evaluate(task: EvalTask): EvalResult {
  const content = contentWith(task.overrides)
  const policy = botPolicies([task.tribe]).find((p) => p.tribe === task.tribe)!
  const boards: RatedBoard[] = []
  for (const seed of task.seeds) {
    const run = playBotRun(content, policy, seed)
    for (const turn of CHECKPOINTS) {
      const board = run.boards[turn - 1]
      const rng = createRng(`${task.ratingSeed}:${task.tribe}:${seed}:${turn}`)
      const opts = task.quick ? { anchors: 6, fights: 6, maxRounds: 3 } : {}
      boards.push({ turn, rating: rateBoard(model(), board, turn, content, rng, opts), board: encodeBoard(board) })
    }
  }
  return { tribe: task.tribe, boards }
}

/** Mean of the values at or above the `q` quantile ("the tribe at its best"). */
export function topMean(xs: number[], q = 0.75): number {
  const s = [...xs].sort((a, b) => a - b).slice(Math.floor(q * xs.length))
  return s.reduce((a, b) => a + b, 0) / Math.max(1, s.length)
}

export function quantile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]
}

export interface GateTable {
  /** offset of each tribe's top-quartile mean from the cross-tribe mean, per checkpoint */
  offsets: Record<string, Record<number, number>>
  /** each tribe's median minus par, per checkpoint */
  medians: Record<string, Record<number, number>>
}

export function gateTable(results: EvalResult[], par: number[]): GateTable {
  const best: Record<number, Record<string, number>> = {}
  const offsets: GateTable['offsets'] = {}
  const medians: GateTable['medians'] = {}
  for (const t of CHECKPOINTS) {
    best[t] = {}
    for (const r of results) best[t][r.tribe] = topMean(r.boards.filter((b) => b.turn === t).map((b) => b.rating))
    const mean = Object.values(best[t]).reduce((a, b) => a + b, 0) / results.length
    for (const r of results) {
      ;(offsets[r.tribe] ??= {})[t] = best[t][r.tribe] - mean
      ;(medians[r.tribe] ??= {})[t] = quantile(r.boards.filter((b) => b.turn === t).map((b) => b.rating), 0.5) - par[t - 1]
    }
  }
  return { offsets, medians }
}

// ---------- head-to-head gate (docs/design.md §7) ----------
// "No tribe at its best overwhelms another": each tribe's peak boards fight every other tribe's peak
// boards at the same checkpoint. Independent of the rating ladder's reference boards.

/** A sample of `count` boards spread evenly through the tribe's top quartile at turn `t`. */
export function peakBoards(r: EvalResult, t: number, count: number): EncodedBoard[] {
  const top = r.boards
    .filter((b) => b.turn === t)
    .sort((a, b) => b.rating - a.rating)
  const quartile = top.slice(0, Math.max(1, Math.ceil(top.length / 4)))
  if (quartile.length <= count) return quartile.map((b) => b.board)
  return Array.from({ length: count }, (_, k) => quartile[Math.floor((k * quartile.length) / count)].board)
}

export interface H2HTask {
  turn: number
  a: Tribe
  b: Tribe
  boardsA: EncodedBoard[]
  boardsB: EncodedBoard[]
  overrides: StatOverrides
  seed: string
}

export interface H2HResult {
  turn: number
  a: Tribe
  b: Tribe
  /** a's win rate vs b (draws count half); every pairing is fought twice, once from each side */
  winRate: number
}

export function headToHead(task: H2HTask): H2HResult {
  const content = contentWith(task.overrides)
  const rng = createRng(`h2h:${task.seed}:${task.turn}:${task.a}:${task.b}`)
  const as = task.boardsA.map((e, i) => decodeBoard(e, `a${i}:`))
  const bs = task.boardsB.map((e, i) => decodeBoard(e, `b${i}:`))
  let score = 0
  for (const x of as) for (const y of bs) score += playMatch(x, y, 2, content, rng)
  return { turn: task.turn, a: task.a, b: task.b, winRate: score / Math.max(1, as.length * bs.length * 2) }
}

export interface H2HTable {
  /** pair[t][a][b] = a's win rate vs b at checkpoint t */
  pair: Record<number, Record<string, Record<string, number>>>
  /** field[tribe][t] = mean win rate vs the other tribes */
  field: Record<string, Record<number, number>>
}

export function h2hTable(results: H2HResult[], tribes: readonly string[]): H2HTable {
  const pair: H2HTable['pair'] = {}
  for (const r of results) {
    const p = (pair[r.turn] ??= {})
    ;(p[r.a] ??= {})[r.b] = r.winRate
    ;(p[r.b] ??= {})[r.a] = 1 - r.winRate
  }
  const field: H2HTable['field'] = {}
  for (const t of CHECKPOINTS) {
    for (const a of tribes) {
      const others = tribes.filter((b) => b !== a).map((b) => pair[t][a][b])
      ;(field[a] ??= {})[t] = others.reduce((x, y) => x + y, 0) / others.length
    }
  }
  return { pair, field }
}
