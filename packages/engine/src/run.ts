// A run: 20 turns, 4 lives (docs/design.md §1). Plain JSON state for persistence.

import { simulateBattle, type BattleResult } from './combat'
import { rankScale, type RankName } from './rating'
import { createRng } from './rng'
import { applyPermanent, cloneBoard, createShop, endTurn, startTurn, type ShopState } from './shop'
import type { Board, ContentIndex } from './types'

export const RUN_TURNS = 20
export const RUN_LIVES = 4
export const RUN_SCHEMA = 2

/** A frozen board from the ghost pool, rated on the global Board Rating scale. */
export interface Ghost {
  id: string
  turn: number
  board: Board
  /** Board Rating (BR) */
  rating: number
  source: 'bot' | 'player'
  contentVersion: string
}

export type Outcome = 'win' | 'loss' | 'draw'

export interface BattleRecord {
  turn: number
  opponentId: string
  opponentRating: number
  /** opponent BR − par for the turn */
  opponentOffset: number
  outcome: Outcome
  /** winner's surviving tiers (positive if you won, negative if you lost) */
  margin: number
  /** your board's BR, filled in once rated */
  boardRating?: number
  /** player rating change from this battle */
  ratingDelta?: number
}

export interface RunState {
  schema: number
  contentVersion: string
  seed: string
  startedAt: string
  /** player rating (offset scale) when the run started; opponents are drawn on this scale */
  scale: number
  /**
   * Set for an unranked run: opponents are drawn at this rank's fixed scale for the whole run and
   * the player rating never moves. Absent = ranked.
   */
  unranked?: { rank: RankName }
  lives: number
  phase: 'shop' | 'battle' | 'over'
  shop: ShopState
  /** board locked in for the current battle */
  lockedBoard: Board | null
  battles: BattleRecord[]
}

export interface RunMode {
  /** unranked run at this rank's fixed scale (`rankScale`); omitted = ranked at `scale` */
  unranked?: RankName
}

/**
 * `scale` is the player's rating for a ranked run. For an unranked run it is ignored: the run is
 * drawn at `rankScale(mode.unranked)`.
 */
export function createRun(
  content: ContentIndex,
  seed: string,
  scale: number,
  startedAt = new Date().toISOString(),
  mode: RunMode = {},
): RunState {
  const shop = createShop(`${seed}:shop`)
  startTurn(shop, content)
  return {
    schema: RUN_SCHEMA,
    contentVersion: content.version,
    seed,
    startedAt,
    scale: mode.unranked ? rankScale(mode.unranked) : scale,
    ...(mode.unranked ? { unranked: { rank: mode.unranked } } : {}),
    lives: RUN_LIVES,
    phase: 'shop',
    shop,
    lockedBoard: null,
    battles: [],
  }
}

/** Ends the shop phase (End of Turn triggers) and locks the board for battle. */
export function lockIn(run: RunState, content: ContentIndex): Board {
  if (run.phase !== 'shop') throw new Error(`Cannot lock in during ${run.phase}`)
  run.lockedBoard = endTurn(run.shop, content)
  run.phase = 'battle'
  return cloneBoard(run.lockedBoard)
}

export interface BattleOutcome {
  result: BattleResult
  record: BattleRecord
}

/** Fights the locked board against `opponent`; updates lives and advances the run. */
export function fight(run: RunState, content: ContentIndex, opponent: Ghost, opponentOffset: number): BattleOutcome {
  if (run.phase !== 'battle' || !run.lockedBoard) throw new Error('No board locked in')
  const turn = run.shop.turn
  const result = simulateBattle(run.lockedBoard, opponent.board, content, createRng(`${run.seed}:battle:${turn}`))
  const outcome: Outcome = result.winner === 0 ? 'win' : result.winner === 1 ? 'loss' : 'draw'
  const record: BattleRecord = {
    turn,
    opponentId: opponent.id,
    opponentRating: opponent.rating,
    opponentOffset,
    outcome,
    margin: outcome === 'loss' ? -result.margin : result.margin,
  }
  run.battles.push(record)
  applyPermanent(run.shop, result.permanent[0])
  if (outcome === 'loss') run.lives -= 1
  return { result, record }
}

/** After the battle replay: start the next turn or end the run. */
export function advance(run: RunState, content: ContentIndex): void {
  if (run.phase !== 'battle') return
  run.lockedBoard = null
  if (run.lives <= 0 || run.shop.turn >= RUN_TURNS) {
    run.phase = 'over'
    return
  }
  startTurn(run.shop, content)
  run.phase = 'shop'
}

export function runSummary(run: RunState) {
  const wins = run.battles.filter((b) => b.outcome === 'win').length
  const losses = run.battles.filter((b) => b.outcome === 'loss').length
  const draws = run.battles.filter((b) => b.outcome === 'draw').length
  const ratingDelta = run.battles.reduce((s, b) => s + (b.ratingDelta ?? 0), 0)
  return { wins, losses, draws, turns: run.battles.length, ratingDelta }
}
