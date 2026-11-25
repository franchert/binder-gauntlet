// Bot drafters: play the shop with the same actions a human uses. They generate the ghost pool
// and drive the balance simulations (docs/design.md §2). Deterministic given the shop seed.

import { cellAt, CELLS, LANES } from './grid'
import {
  boardCount,
  BUY_COST,
  buy,
  chooseDiscover,
  applyPermanent,
  cloneBoard,
  createShop,
  endTurn,
  play,
  REROLL_COST,
  reroll,
  sellFromBench,
  sellFromBoard,
  startTurn,
  upgradeTier,
  type ShopState,
} from './shop'
import { RUN_TURNS } from './run'
import { simulateBattle } from './combat'
import { createRng } from './rng'
import type { Board, CardDef, ContentIndex, Rank, Tribe, UnitInstance } from './types'
import { getCard, rankOf } from './types'
import { cardValue, unitValue } from './value'

export interface BotPolicy {
  id: string
  /** committed tribe; its cards get `tribeBias` extra score */
  tribe?: Tribe
  tribeBias: number
  /** target shop tier by turn (index 0 = turn 1); turns past the end use the last entry */
  curve: number[]
}

const CURVE_STANDARD = [1, 2, 2, 3, 3, 4, 4, 5, 5, 5, 6, 6]
const CURVE_FAST = [1, 2, 3, 3, 4, 4, 5, 5, 6, 6, 6, 6]

export function botPolicies(tribes: readonly Tribe[]): BotPolicy[] {
  return [
    { id: 'value', tribeBias: 0, curve: CURVE_STANDARD },
    { id: 'tempo', tribeBias: 0, curve: CURVE_FAST },
    ...tribes.map((t) => ({ id: `committed-${t}`, tribe: t, tribeBias: 10, curve: CURVE_STANDARD })),
  ]
}

function copiesOwned(s: ShopState, cardId: string, rank: Rank = 0): number {
  return [...s.board, ...s.bench].filter((u) => u && rankOf(u) === rank && u.cardId === cardId).length
}

function offerScore(s: ShopState, content: ContentIndex, policy: BotPolicy, card: CardDef): number {
  let score = cardValue(card, content)
  if (policy.tribe) {
    if (card.tribe === policy.tribe) score += policy.tribeBias + card.tier
    else if (card.tribe !== 'neutral') score -= policy.tribeBias
  }
  const copies = copiesOwned(s, card.id)
  const gilded = copiesOwned(s, card.id, 1)
  if (copies === 2) score += 8
  else if (copies === 1) score += 1.5
  // chase a Diamond: every Gilded copy makes further copies worth more; completing it is a big swing
  score += 2 * gilded
  if (copies === 2 && gilded === 2) score += 8
  return score
}

function weakestBoardCell(s: ShopState, content: ContentIndex, policy: BotPolicy): number {
  let worst = -1
  let worstScore = Infinity
  s.board.forEach((u, cell) => {
    if (!u) return
    let v = unitValue(u, content)
    if (policy.tribe && getCard(content, u.cardId).tribe === policy.tribe) v += policy.tribeBias
    if (v < worstScore) {
      worstScore = v
      worst = cell
    }
  })
  return worst
}

function boardUnitScore(s: ShopState, content: ContentIndex, policy: BotPolicy, cell: number): number {
  const u = s.board[cell]
  if (!u) return -Infinity
  let v = unitValue(u, content)
  if (policy.tribe && getCard(content, u.cardId).tribe === policy.tribe) v += policy.tribeBias
  return v
}

function playBench(s: ShopState, content: ContentIndex) {
  for (let i = 0; i < s.bench.length; i += 1) {
    if (!s.bench[i]) continue
    const free = s.board.findIndex((u) => u === null)
    if (free === -1) return
    play(s, content, i, free)
  }
}

/** Arrange a board heuristically: tough melee in front, reserves in the middle, Ranged at the back. */
export function autoArrange(board: Board, content: ContentIndex): Board {
  const units = board.filter((u): u is UnitInstance => !!u)
  const ranged = units.filter((u) => u.keywords.includes('ranged'))
  const melee = units.filter((u) => !u.keywords.includes('ranged'))
  const frontScore = (u: UnitInstance) => {
    const card = getCard(content, u.cardId)
    const onDeath = (card.abilities ?? []).some((a) => a.trigger === 'onDeath') ? 3 : 0
    return (
      u.health +
      u.attack * 0.6 +
      (u.keywords.includes('guard') ? 8 : 0) +
      (u.keywords.includes('ward') ? 4 : 0) +
      (u.keywords.includes('rebirth') ? 3 : 0) +
      onDeath
    )
  }
  melee.sort((a, b) => frontScore(b) - frontScore(a))
  ranged.sort((a, b) => b.attack - a.attack)
  const laneOrder = [1, 0, 2]
  const out: Board = Array.from({ length: CELLS }, () => null)
  const backRanged = ranged.slice(0, LANES)
  const rest = [...melee, ...ranged.slice(LANES)]
  // back row: ranged first, then the weakest leftovers
  const frontAndMid = rest.slice(0, Math.max(0, 2 * LANES))
  const backFill = rest.slice(2 * LANES)
  frontAndMid.forEach((u, i) => {
    out[cellAt(Math.floor(i / LANES), laneOrder[i % LANES])] = u
  })
  ;[...backRanged, ...backFill].forEach((u, i) => {
    out[cellAt(2, laneOrder[i % LANES])] = u
  })
  return out
}

/** Plays one shop phase for a bot and returns the board it fights with. */
export function botShopTurn(s: ShopState, content: ContentIndex, policy: BotPolicy): Board {
  startTurn(s, content)

  const resolveDiscovers = () => {
    while (s.discover.length > 0) {
      const options = s.discover[0]
      if (s.bench.every((u) => u !== null)) {
        // make room by selling the weakest bench unit
        let worst = 0
        s.bench.forEach((u, i) => {
          if (u && unitValue(u, content) < unitValue(s.bench[worst]!, content)) worst = i
        })
        sellFromBench(s, content, worst)
      }
      let best = 0
      options.forEach((id, i) => {
        if (offerScore(s, content, policy, getCard(content, id)) > offerScore(s, content, policy, getCard(content, options[best]))) best = i
      })
      if (!chooseDiscover(s, content, best).ok) break
    }
  }

  resolveDiscovers()
  const target = policy.curve[Math.min(policy.curve.length - 1, s.turn - 1)]
  while (s.tier < target && s.gold >= s.upgradeCost) upgradeTier(s)

  for (let guard = 0; guard < 40; guard += 1) {
    playBench(s, content)
    resolveDiscovers()
    playBench(s, content)
    if (s.offers.length === 0 && s.gold >= REROLL_COST + BUY_COST) {
      reroll(s, content)
      continue
    }
    let bestIdx = -1
    let bestScore = -Infinity
    s.offers.forEach((o, i) => {
      const sc = offerScore(s, content, policy, getCard(content, o.cardId))
      if (sc > bestScore) {
        bestScore = sc
        bestIdx = i
      }
    })
    const full = boardCount(s.board) >= CELLS
    const worstCell = full ? weakestBoardCell(s, content, policy) : -1
    const worthIt = bestIdx >= 0 && (!full || bestScore > boardUnitScore(s, content, policy, worstCell) + 2)
    if (s.gold >= BUY_COST && worthIt) {
      if (full) sellFromBoard(s, content, worstCell)
      buy(s, content, bestIdx)
      continue
    }
    if (s.gold >= REROLL_COST + BUY_COST) {
      reroll(s, content)
      continue
    }
    break
  }
  playBench(s, content)
  // leftover gold is lost at end of turn: spend it on rerolls if anything on board grows from them
  const rerollPays = s.board.some((u) => u && (getCard(content, u.cardId).abilities ?? []).some((a) => a.trigger === 'onReroll'))
  for (let n = 0; rerollPays && n < 10 && s.gold >= REROLL_COST; n += 1) reroll(s, content)
  s.board = autoArrange(s.board, content)
  return endTurn(s, content)
}

const hasPermanentBuff = (card: CardDef): boolean =>
  (card.abilities ?? []).some((a) => a.effect.kind === 'buff' && a.effect.permanent)

export interface BotRun {
  policy: string
  seed: string
  /** board fielded on each turn (index 0 = turn 1) */
  boards: Board[]
  tiers: number[]
}

export function playBotRun(content: ContentIndex, policy: BotPolicy, seed: string, turns = RUN_TURNS): BotRun {
  const s = createShop(`${policy.id}:${seed}`)
  const boards: Board[] = []
  const tiers: number[] = []
  // Permanent battle buffs only grow by fighting, so a board that has one fights a sparring bot (the
  // value drafter on its own seed, kept in step lazily) and keeps the gains, as a player's would.
  const spar = createShop(`spar:${seed}`)
  const sparPolicy: BotPolicy = { id: 'value', tribeBias: 0, curve: CURVE_STANDARD }
  let sparBoard: Board = []
  for (let t = 0; t < turns; t += 1) {
    const board = botShopTurn(s, content, policy)
    boards.push(cloneBoard(board))
    tiers.push(s.tier)
    if (board.some((u) => u && hasPermanentBuff(getCard(content, u.cardId)))) {
      while (spar.turn < s.turn) sparBoard = botShopTurn(spar, content, sparPolicy)
      const result = simulateBattle(board, sparBoard, content, createRng(`spar:${seed}:${s.turn}`), { record: false })
      applyPermanent(s, result.permanent[0])
    }
  }
  return { policy: policy.id, seed, boards, tiers }
}
