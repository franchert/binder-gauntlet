// Board Rating (BR) + Player Rating (PR). docs/design.md §3.
//
// BR: one Elo-scale number for any board on any turn. A frozen ladder of anchor boards is fitted
//     once per content version (Bradley–Terry on a round-robin); any other board is rated by
//     fighting anchors near its level and solving for the rating that best explains the results.
// Par: median bot BR per turn. Board offset = BR − par(turn) = "how strong for its turn".
// PR: lives on the offset scale (0 = plays at par); displayed as 1500 + PR.

import { simulateBattle } from './combat'
import type { Rng } from './rng'
import type { Board, ContentIndex } from './types'

export const ELO_SCALE = 400
export const BR_BASE = 1000 // median turn-1 anchor
export const PR_DISPLAY_BASE = 1500
export const PR_K = 20
/** pseudo-draws per pairing: keeps ratings finite when one side always wins */
const PRIOR_DRAWS = 1

export const winProb = (ra: number, rb: number): number => 1 / (1 + Math.pow(10, (rb - ra) / ELO_SCALE))

export interface Anchor {
  id: string
  turn: number
  board: Board
  rating: number
}

export interface RatingModel {
  contentVersion: string
  anchors: Anchor[]
  /** par[turn - 1] = median bot BR on that turn */
  par: number[]
}

export interface PairResult {
  i: number
  j: number
  /** score for i (win 1, draw 0.5) summed over n fights */
  score: number
  n: number
}

/** Scores board A against board B over n seeded fights (A as side 0 for half, side 1 for half). */
export function playMatch(a: Board, b: Board, n: number, content: ContentIndex, rng: Rng): number {
  let score = 0
  for (let k = 0; k < n; k += 1) {
    const aFirst = k % 2 === 0
    const r = aFirst
      ? simulateBattle(a, b, content, rng, { record: false })
      : simulateBattle(b, a, content, rng, { record: false })
    const aSide = aFirst ? 0 : 1
    score += r.winner === 'draw' ? 0.5 : r.winner === aSide ? 1 : 0
  }
  return score
}

/**
 * Bradley–Terry fit on the Elo scale (damped diagonal Newton, pseudo-draw smoothing).
 * Ratings are shifted so the median of `pinGroup` sits at BR_BASE.
 */
export function fitRatings(count: number, results: PairResult[], pinGroup: number[], iterations = 500): number[] {
  const r = new Array<number>(count).fill(0)
  const c = Math.log(10) / ELO_SCALE
  for (let it = 0; it < iterations; it += 1) {
    const grad = new Array<number>(count).fill(0)
    const hess = new Array<number>(count).fill(1e-9)
    for (const { i, j, score, n } of results) {
      const p = winProb(r[i], r[j])
      const nn = n + PRIOR_DRAWS
      const g = c * (score + PRIOR_DRAWS * 0.5 - nn * p)
      const h = c * c * nn * p * (1 - p)
      grad[i] += g
      grad[j] -= g
      hess[i] += h
      hess[j] += h
    }
    let maxMove = 0
    for (let k = 0; k < count; k += 1) {
      const move = Math.max(-100, Math.min(100, (0.7 * grad[k]) / hess[k]))
      r[k] += move
      maxMove = Math.max(maxMove, Math.abs(move))
    }
    if (maxMove < 0.05) break
  }
  const pinned = pinGroup.map((k) => r[k]).sort((a, b) => a - b)
  const median = pinned.length ? pinned[Math.floor(pinned.length / 2)] : 0
  return r.map((x) => x - median + BR_BASE)
}

/** Maximum-likelihood rating of one board given scores against fixed-rating opponents. */
export function solveRating(games: { rating: number; score: number; n: number }[]): number {
  if (games.length === 0) return BR_BASE
  let lo = Math.min(...games.map((g) => g.rating)) - 4000
  let hi = Math.max(...games.map((g) => g.rating)) + 4000
  // d/dR log-likelihood is monotone decreasing in R: bisection on its sign.
  const slope = (R: number) =>
    games.reduce((sum, g) => sum + (g.score + PRIOR_DRAWS * 0.5) - (g.n + PRIOR_DRAWS) * winProb(R, g.rating), 0)
  for (let k = 0; k < 60; k += 1) {
    const mid = (lo + hi) / 2
    if (slope(mid) > 0) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

export interface RateOptions {
  /** anchors per round */
  anchors?: number
  /** fights per anchor */
  fights?: number
  /** minimum rounds; more are added (up to maxRounds) until a round has mixed results */
  rounds?: number
  maxRounds?: number
  /** starting guess; defaults to par for `turn` */
  guess?: number
}

/**
 * Rates a board against the anchor ladder. Adaptive: each round faces the unused anchors nearest the
 * current estimate, and rounds continue until the board is bracketed (that round's score is mixed),
 * so boards far from the starting guess don't saturate.
 */
export function rateBoard(model: RatingModel, board: Board, turn: number, content: ContentIndex, rng: Rng, opts: RateOptions = {}): number {
  const perRound = opts.anchors ?? 10
  const fights = opts.fights ?? 12
  const minRounds = opts.rounds ?? 2
  const maxRounds = Math.max(minRounds, opts.maxRounds ?? 6)
  if (!board.some(Boolean)) return Math.min(...model.anchors.map((a) => a.rating)) - 200
  let estimate = opts.guess ?? parFor(model, turn)
  const games: { rating: number; score: number; n: number }[] = []
  const used = new Set<string>()
  for (let round = 0; round < maxRounds; round += 1) {
    const near = model.anchors
      .filter((a) => !used.has(a.id))
      .sort((a, b) => Math.abs(a.rating - estimate) - Math.abs(b.rating - estimate))
      .slice(0, perRound)
    if (near.length === 0) break
    let roundScore = 0
    for (const a of near) {
      used.add(a.id)
      const score = playMatch(board, a.board, fights, content, rng)
      roundScore += score
      games.push({ rating: a.rating, score, n: fights })
    }
    estimate = solveRating(games)
    const frac = roundScore / (near.length * fights)
    if (round + 1 >= minRounds && frac > 0.15 && frac < 0.85) break
  }
  return Math.round(estimate)
}

export function parFor(model: RatingModel, turn: number): number {
  const i = Math.max(0, Math.min(model.par.length - 1, turn - 1))
  return model.par[i]
}

export const boardOffset = (model: RatingModel, br: number, turn: number): number => br - parFor(model, turn)

// ---------- player rating ----------

/**
 * Margin that counts as a fully decisive result on a given turn. Capped at turn 12: shop tiers stop
 * rising around turn 11, so surviving-tier margins plateau too.
 */
export const DECISIVE_TURN_CAP = 12
export const decisiveMargin = (turn: number): number => 2 + 1.5 * Math.min(turn, DECISIVE_TURN_CAP)

/** Actual score in [0, 1]: wins 0.75–1 and losses 0–0.25 scaled by margin; draw 0.5. */
export function battleScore(outcome: 'win' | 'loss' | 'draw', margin: number, turn: number): number {
  if (outcome === 'draw') return 0.5
  const m = Math.min(1, Math.abs(margin) / decisiveMargin(turn))
  return outcome === 'win' ? 0.75 + 0.25 * m : 0.25 - 0.25 * m
}

export const expectedScore = (pr: number, opponentOffset: number): number => winProb(pr, opponentOffset)

export function ratingDelta(pr: number, opponentOffset: number, score: number, k = PR_K): number {
  return k * (score - expectedScore(pr, opponentOffset))
}

export const RANKS = [
  { name: 'Bronze', min: -Infinity },
  { name: 'Silver', min: 1400 },
  { name: 'Gold', min: 1550 },
  { name: 'Platinum', min: 1700 },
  { name: 'Diamond', min: 1850 },
  { name: 'Mythic', min: 2000 },
] as const

export type RankName = (typeof RANKS)[number]['name']

export const displayRating = (pr: number): number => Math.round(PR_DISPLAY_BASE + pr)

/**
 * Fixed run scale (PR, offset scale) for an unranked run at `rank`: the middle of the rank's
 * displayed band. The open-ended ends (Bronze, Mythic) take one band width (150) from their edge.
 */
export function rankScale(rank: RankName): number {
  const i = RANKS.findIndex((r) => r.name === rank)
  if (i < 0) throw new Error(`Unknown rank ${rank}`)
  const lo = RANKS[i].min
  const hi = RANKS[i + 1]?.min ?? null
  const width = 150
  const mid = lo === -Infinity ? hi! - width / 2 : hi === null ? lo + width / 2 : (lo + hi) / 2
  return mid - PR_DISPLAY_BASE
}

export function rankFor(pr: number): { name: string; next: number | null } {
  const d = displayRating(pr)
  let idx = 0
  RANKS.forEach((r, i) => {
    if (d >= r.min) idx = i
  })
  return { name: RANKS[idx].name, next: RANKS[idx + 1]?.min ?? null }
}
