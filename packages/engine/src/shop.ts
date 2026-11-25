// Shop phase: economy, tiers, bench, shop-phase triggers, triples → Gilded / Diamond + discover.
// State is a plain JSON-serialisable object; actions mutate it in place and return an ActionResult.
// RNG state lives inside the ShopState so a saved run resumes identically.

import { adjacentCells, CELLS, emptyBoard, findFreeCell, laneOf, rowOf } from './grid'
import { createRngFromState, hashSeed, type Rng } from './rng'
import type { Ability, Board, CardDef, ContentIndex, Rank, Selector, ShopTrigger, Tier, UnitInstance } from './types'
import { abilityMult, getCard, rankOf, STAT_MULT, statMult } from './types'

export const BUY_COST = 3
export const SELL_VALUE = 1
export const REROLL_COST = 1
export const BENCH_SIZE = 7
export const MAX_GOLD = 10
export const MAX_TIER = 6
/** cost to upgrade TO tier n (index = target tier) */
export const UPGRADE_BASE: Record<number, number> = { 2: 5, 3: 7, 4: 8, 5: 9, 6: 10 }
export const OFFERS_BY_TIER: Record<number, number> = { 1: 3, 2: 4, 3: 4, 4: 5, 5: 5, 6: 6 }
export const DISCOVER_CHOICES = 3

export const goldForTurn = (turn: number): number => Math.min(2 + turn, MAX_GOLD)

export interface ShopOffer {
  id: string
  cardId: string
}

export interface ShopState {
  turn: number
  gold: number
  tier: number
  upgradeCost: number
  offers: ShopOffer[]
  frozen: boolean
  board: Board
  bench: (UnitInstance | null)[]
  /** card ids offered by a triple reward; pick one with chooseDiscover */
  discover: string[][]
  /** which merge earned each `discover` entry (parallel array) */
  discoverKind: ('gilded' | 'diamond')[]
  rngState: number
  uidSeq: number
  /** per-unit ability fire counts this turn (for `limit` on shop triggers) */
  fires: Record<string, number[]>
}

export type ActionResult = { ok: true } | { ok: false; reason: string }
const ok: ActionResult = { ok: true }
const fail = (reason: string): ActionResult => ({ ok: false, reason })

export function createShop(seed: string | number): ShopState {
  return {
    turn: 0,
    gold: 0,
    tier: 1,
    upgradeCost: UPGRADE_BASE[2] + 1, // first startTurn decrements it to the base
    offers: [],
    frozen: false,
    board: emptyBoard<UnitInstance>(),
    bench: Array.from({ length: BENCH_SIZE }, () => null),
    discover: [],
    discoverKind: [],
    rngState: hashSeed(seed),
    uidSeq: 0,
    fires: {},
  }
}

function withRng<T>(s: ShopState, fn: (rng: Rng) => T): T {
  const rng = createRngFromState(s.rngState)
  const out = fn(rng)
  s.rngState = rng.getState()
  return out
}

const nextUid = (s: ShopState, prefix = 'u') => `${prefix}${(s.uidSeq += 1)}`

/** Shop-eligible cards at or below `tier`, optionally filtered by tribe. */
export function poolFor(content: ContentIndex, tier: number, tribe?: string): CardDef[] {
  const out: CardDef[] = []
  for (let t = 1; t <= tier; t += 1) {
    for (const c of content.byTier[t] ?? []) if (!tribe || c.tribe === tribe) out.push(c)
  }
  return out
}

function rollOffers(s: ShopState, content: ContentIndex) {
  const pool = poolFor(content, s.tier)
  s.offers = withRng(s, (rng) =>
    Array.from({ length: OFFERS_BY_TIER[s.tier] }, () => ({ id: nextUid(s, 'o'), cardId: rng.pick(pool)!.id })),
  )
}

export function startTurn(s: ShopState, content: ContentIndex): void {
  s.turn += 1
  s.gold = goldForTurn(s.turn)
  if (s.tier < MAX_TIER) s.upgradeCost = Math.max(0, s.upgradeCost - 1)
  s.fires = {}
  if (s.frozen && s.offers.length > 0) {
    s.frozen = false
  } else {
    s.frozen = false
    rollOffers(s, content)
  }
}

export function reroll(s: ShopState, content: ContentIndex): ActionResult {
  if (s.gold < REROLL_COST) return fail('Not enough gold')
  s.gold -= REROLL_COST
  s.frozen = false
  rollOffers(s, content)
  for (let cell = 0; cell < CELLS; cell += 1) {
    const u = s.board[cell]
    if (u) fireShop(s, content, u, cell, 'onReroll')
  }
  return ok
}

export function toggleFreeze(s: ShopState): ActionResult {
  s.frozen = !s.frozen
  return ok
}

export function upgradeTier(s: ShopState): ActionResult {
  if (s.tier >= MAX_TIER) return fail('Already at max tier')
  if (s.gold < s.upgradeCost) return fail('Not enough gold')
  s.gold -= s.upgradeCost
  s.tier += 1
  s.upgradeCost = s.tier < MAX_TIER ? UPGRADE_BASE[s.tier + 1] : 0
  return ok
}

const freeBenchSlot = (s: ShopState) => s.bench.findIndex((u) => u === null)

function newUnit(s: ShopState, card: CardDef, rank: Rank = 0): UnitInstance {
  const m = STAT_MULT[rank]
  const unit: UnitInstance = {
    uid: nextUid(s),
    cardId: card.id,
    attack: card.attack * m,
    health: card.health * m,
    keywords: [...(card.keywords ?? [])],
    gilded: rank >= 1,
  }
  if (rank === 2) unit.diamond = true
  return unit
}

export function buy(s: ShopState, content: ContentIndex, offerIndex: number): ActionResult {
  const offer = s.offers[offerIndex]
  if (!offer) return fail('No such offer')
  if (s.gold < BUY_COST) return fail('Not enough gold')
  const slot = freeBenchSlot(s)
  if (slot === -1) return fail('Hand is full')
  s.gold -= BUY_COST
  s.offers.splice(offerIndex, 1)
  s.bench[slot] = newUnit(s, getCard(content, offer.cardId))
  checkTriples(s, content)
  return ok
}

/** Play a bench unit onto an empty board cell; fires On Play and Ally Joins. */
export function play(s: ShopState, content: ContentIndex, benchIndex: number, cell: number): ActionResult {
  const unit = s.bench[benchIndex]
  if (!unit) return fail('No unit in that hand slot')
  if (cell < 0 || cell >= CELLS) return fail('Invalid cell')
  if (s.board[cell]) return fail('Cell is occupied')
  s.bench[benchIndex] = null
  s.board[cell] = unit
  fireShop(s, content, unit, cell, 'onPlay')
  announceArrival(s, content, unit)
  return ok
}

/** Move/swap units on the board (no triggers). */
export function moveOnBoard(s: ShopState, from: number, to: number): ActionResult {
  if (from === to) return ok
  if (!s.board[from]) return fail('No unit there')
  const tmp = s.board[to]
  s.board[to] = s.board[from]
  s.board[from] = tmp
  return ok
}

export function sellFromBoard(s: ShopState, content: ContentIndex, cell: number): ActionResult {
  const unit = s.board[cell]
  if (!unit) return fail('No unit there')
  s.board[cell] = null
  s.gold = s.gold + SELL_VALUE
  fireShop(s, content, unit, cell, 'onSell')
  return ok
}

export function sellFromBench(s: ShopState, content: ContentIndex, benchIndex: number): ActionResult {
  const unit = s.bench[benchIndex]
  if (!unit) return fail('No unit there')
  s.bench[benchIndex] = null
  s.gold += SELL_VALUE
  fireShop(s, content, unit, null, 'onSell')
  return ok
}

export function chooseDiscover(s: ShopState, content: ContentIndex, choice: number): ActionResult {
  const options = s.discover[0]
  if (!options) return fail('Nothing to choose')
  const cardId = options[choice]
  if (!cardId) return fail('Invalid choice')
  const slot = freeBenchSlot(s)
  if (slot === -1) return fail('Hand is full')
  s.discover.shift()
  s.discoverKind.shift()
  s.bench[slot] = newUnit(s, getCard(content, cardId))
  checkTriples(s, content)
  return ok
}

/** End of shop phase: End of Turn triggers. Returns a deep copy of the board for battle. */
export function endTurn(s: ShopState, content: ContentIndex): Board {
  for (let cell = 0; cell < CELLS; cell += 1) {
    const u = s.board[cell]
    if (u) fireShop(s, content, u, cell, 'endOfTurn')
  }
  return cloneBoard(s.board)
}

/** Applies a battle's permanent gains (`BattleResult.permanent` for this side) to the board's units. */
export function applyPermanent(s: ShopState, gains: readonly { uid: string; attack: number; health: number }[]): void {
  for (const g of gains) {
    const u = s.board.find((x) => x?.uid === g.uid)
    if (!u) continue
    u.attack += g.attack
    u.health += g.health
  }
}

export const cloneBoard = (b: Board): Board => b.map((u) => (u ? { ...u, keywords: [...u.keywords] } : null))

// ---------- triples ----------

/**
 * Merges triples until none remain: 3 plain copies → Gilded, 3 Gilded copies → Diamond. Buffs above
 * each copy's own base carry over; keywords are unioned. Each merge queues a next-tier discover.
 */
function checkTriples(s: ShopState, content: ContentIndex) {
  for (;;) {
    const found = findTriple(s, 0) ?? findTriple(s, 1)
    if (!found) return
    const { cardId, from } = found
    const to = (from + 1) as Rank
    const card = getCard(content, cardId)
    const matches = (u: UnitInstance | null): u is UnitInstance => !!u && u.cardId === cardId && rankOf(u) === from
    let taken = 0
    let boardCell: number | null = null
    let bonusAtk = 0
    let bonusHp = 0
    const keywords = new Set(card.keywords ?? [])
    const take = (u: UnitInstance) => {
      const base = statMult(u)
      bonusAtk += Math.max(0, u.attack - card.attack * base)
      bonusHp += Math.max(0, u.health - card.health * base)
      u.keywords.forEach((k) => keywords.add(k))
      taken += 1
    }
    for (let c = 0; c < CELLS && taken < 3; c += 1) {
      const u = s.board[c]
      if (matches(u)) {
        take(u)
        s.board[c] = null
        if (boardCell === null) boardCell = c
      }
    }
    for (let i = 0; i < BENCH_SIZE && taken < 3; i += 1) {
      const u = s.bench[i]
      if (matches(u)) {
        take(u)
        s.bench[i] = null
      }
    }
    const merged = newUnit(s, card, to)
    merged.attack += bonusAtk
    merged.health += bonusHp
    merged.keywords = [...keywords]
    if (boardCell !== null) s.board[boardCell] = merged
    else s.bench[freeBenchSlot(s)] = merged
    const rewardTier = Math.min(MAX_TIER, s.tier + 1)
    const pool = poolFor(content, rewardTier).filter((c) => c.tier === rewardTier)
    s.discover.push(withRng(s, (rng) => rng.shuffle(pool).slice(0, DISCOVER_CHOICES).map((c) => c.id)))
    s.discoverKind.push(to === 2 ? 'diamond' : 'gilded')
  }
}

/** First card id with 3+ owned copies at `rank` (board, then hand). */
function findTriple(s: ShopState, rank: Rank): { cardId: string; from: Rank } | null {
  const counts = new Map<string, number>()
  for (const u of [...s.board, ...s.bench]) {
    if (u && rankOf(u) === rank) counts.set(u.cardId, (counts.get(u.cardId) ?? 0) + 1)
  }
  const cardId = [...counts.entries()].find(([, n]) => n >= 3)?.[0]
  return cardId ? { cardId, from: rank } : null
}

// ---------- shop-phase abilities ----------

function boardUnits(s: ShopState): { u: UnitInstance; cell: number }[] {
  const out: { u: UnitInstance; cell: number }[] = []
  s.board.forEach((u, cell) => u && out.push({ u, cell }))
  return out
}

function announceArrival(s: ShopState, content: ContentIndex, arrived: UnitInstance) {
  const arrivedCard = getCard(content, arrived.cardId)
  for (const { u, cell } of boardUnits(s)) {
    if (u === arrived) continue
    fireShop(s, content, u, cell, 'onAllySummoned', arrivedCard)
  }
}

function selectShop(s: ShopState, content: ContentIndex, source: UnitInstance, cell: number | null, sel: Selector | undefined, rng: Rng): UnitInstance[] {
  const kind = sel?.kind ?? 'self'
  const tribeOk = (u: UnitInstance) => !sel?.tribe || getCard(content, u.cardId).tribe === sel.tribe
  const allies = boardUnits(s).filter(({ u }) => u !== source && tribeOk(u))
  switch (kind) {
    case 'self':
      return [source]
    case 'adjacent':
      return cell === null ? [] : adjacentCells(cell).map((c) => s.board[c]).filter((u): u is UnitInstance => !!u && u !== source && tribeOk(u))
    case 'lane':
      return cell === null ? [] : allies.filter((a) => laneOf(a.cell) === laneOf(cell)).map((a) => a.u)
    case 'row':
      return cell === null ? [] : allies.filter((a) => rowOf(a.cell) === rowOf(cell)).map((a) => a.u)
    case 'randomAlly':
      return rng.shuffle(allies.map((a) => a.u)).slice(0, sel?.count ?? 1)
    case 'allAllies':
      return allies.map((a) => a.u)
    default:
      return [] // enemy selectors do nothing in the shop
  }
}

function fireShop(s: ShopState, content: ContentIndex, unit: UnitInstance, cell: number | null, trigger: ShopTrigger, other?: CardDef) {
  const card = getCard(content, unit.cardId)
  const abilities = card.abilities ?? []
  abilities.forEach((ab, idx) => {
    if (ab.trigger !== trigger) return
    if (ab.ifTribe && other && other.tribe !== ab.ifTribe) return
    const counts = (s.fires[unit.uid] ??= abilities.map(() => 0))
    if (ab.limit !== undefined && counts[idx] >= ab.limit) return
    counts[idx] += 1
    applyShop(s, content, unit, cell, ab)
  })
}

function applyShop(s: ShopState, content: ContentIndex, source: UnitInstance, cell: number | null, ab: Ability) {
  const m = abilityMult(source)
  const eff = ab.effect
  withRng(s, (rng) => {
    switch (eff.kind) {
      case 'buff':
        for (const u of selectShop(s, content, source, cell, ab.target, rng)) {
          u.attack += eff.attack * m
          u.health += eff.health * m
        }
        return
      case 'grantKeyword':
        for (const u of selectShop(s, content, source, cell, ab.target, rng)) {
          if (!u.keywords.includes(eff.keyword)) u.keywords.push(eff.keyword)
        }
        return
      case 'gainGold':
        s.gold += eff.amount * m
        return
      case 'addCard': {
        const pool = poolFor(content, s.tier, eff.tribe)
        for (let i = 0; i < m; i += 1) {
          const slot = freeBenchSlot(s)
          if (slot === -1 || pool.length === 0) return
          s.bench[slot] = newUnit(s, rng.pick(pool)!)
        }
        return
      }
      case 'summon': {
        const card = getCard(content, eff.cardId)
        for (let i = 0; i < eff.count * m; i += 1) {
          const at = findFreeCell((c) => !s.board[c], cell ?? 0)
          if (at === null) return
          const token = newUnit(s, card)
          s.board[at] = token
        }
        return
      }
      case 'damage':
      case 'removeKeyword':
        return // no enemies in the shop
    }
  })
}

export const boardCount = (b: Board) => b.filter(Boolean).length
export const tierOf = (content: ContentIndex, u: UnitInstance): Tier => getCard(content, u.cardId).tier
