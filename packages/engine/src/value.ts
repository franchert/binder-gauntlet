// Static cost budget (docs/design.md §2). One "point" ≈ one attack or one health.
// Used by `cards:audit` to keep new cards near their tier budget, and by bots as a heuristic.
// These weights are a starting point; the simulation-based tribe gate is the real arbiter.

import type { Ability, CardDef, ContentIndex, Effect, Keyword, Selector, Trigger, UnitInstance } from './types'
import { abilityMult, getCard } from './types'

/** Target total value per shop tier. */
export const TIER_BUDGET: Record<number, number> = { 1: 5, 2: 8, 3: 11, 4: 15, 5: 19, 6: 24 }
/** Coarse sanity bound (typos, wild outliers). The simulation tribe gate is the real arbiter. */
export const BUDGET_TOLERANCE = 0.3

export function keywordValue(k: Keyword, attack: number, health: number, tier: number): number {
  switch (k) {
    case 'guard':
      return 0.05 * health
    case 'ward':
      return 1.5 + tier * 0.8
    case 'ranged':
      return 0.5 * attack + 0.5
    case 'cleave':
      return 0.7 * attack
    case 'pierce':
      return 0.3 * attack
    case 'venom':
      return 3 + tier * 1.2
    case 'twinStrike':
      return 0.8 * attack
    case 'rebirth':
      return 0.25 * attack + 1 + tier * 0.4
    case 'lunge':
      return 0.25 * attack
    case 'hunter':
      return 0.2 * attack
    case 'wild':
      return 0
    case 'infiltrate':
      return 0.3 * attack + 0.5
    case 'banish':
      return 1 + tier * 0.5
  }
}

/** Expected number of fires over a unit's useful life (permanent shop triggers compound). */
const TRIGGER_FREQUENCY: Record<Trigger, number> = {
  onPlay: 1,
  endOfTurn: 1.8, // permanent growth; sims show it is worth less than ~3 full fires
  onSell: 0.6,
  onAllySummoned: 2,
  onReroll: 3, // capped per turn by `limit` below
  startOfBattle: 1,
  onAttack: 2,
  onHurt: 1.5,
  onDeath: 1,
  onAllyDeath: 3.5,
  onKill: 1,
  // only Wildkin summons mid-battle (~1 opponent in 6), but a Wildkin board summons several times
  onEnemySummoned: 1.5,
}

/** Shop-phase buffs are permanent; battle-phase buffs last one fight. */
const PERMANENCE: Record<Trigger, number> = {
  onPlay: 1,
  endOfTurn: 1,
  onSell: 1,
  onAllySummoned: 1,
  onReroll: 1,
  startOfBattle: 0.7,
  onAttack: 0.7,
  onHurt: 0.7,
  onDeath: 0.8,
  onAllyDeath: 0.7,
  onKill: 0.7,
  onEnemySummoned: 0.7,
}

/**
 * A permanent battle buff counts for this fight and is kept for every later one, so it is worth more
 * than a shop-phase buff of the same size (calibrated on Bone Pile, docs/design.md §13).
 */
const PERMANENT_BATTLE_BUFF = 3

function targetCount(sel: Selector | undefined, fallback: Selector['kind']): number {
  const kind = sel?.kind ?? fallback
  const tribeFactor = sel?.tribe ? 0.6 : 1 // boards are mixed, so tribe-only selectors hit fewer units
  switch (kind) {
    case 'self':
      return 1
    case 'adjacent':
      return 2 * tribeFactor
    case 'lane':
    case 'row':
      return 1.3 * tribeFactor
    case 'randomAlly':
    case 'randomEnemy':
      return sel?.count ?? 1
    case 'allAllies':
      return 4 * tribeFactor
    case 'allEnemies':
      return 4
    case 'frontEnemy':
    case 'attacker':
    case 'summoned':
      return 1
  }
}

function effectValue(eff: Effect, ab: Ability, content: ContentIndex | undefined): number {
  switch (eff.kind) {
    case 'buff':
      return (eff.attack + eff.health) * targetCount(ab.target, 'self')
    case 'damage':
      return eff.amount * 0.9 * targetCount(ab.target, 'randomEnemy')
    case 'summon': {
      const tok = content?.cards[eff.cardId]
      return (tok ? cardStatValue(tok) : 2) * eff.count
    }
    case 'grantKeyword':
      return keywordValue(eff.keyword, 3, 4, 2) * targetCount(ab.target, 'self')
    case 'removeKeyword':
      // stripping a defensive keyword is worth about what granting it would be, discounted when the
      // opponent may not have it
      return keywordValue(eff.keyword, 3, 4, 3) * 0.6 * targetCount(ab.target, 'randomEnemy')
    case 'gainGold':
      return eff.amount * 2.5 // early gold compounds into extra units (Corsair T4 sims)
    case 'addCard':
      return 4
  }
}

export function abilityValue(ab: Ability, content?: ContentIndex): number {
  let freq = TRIGGER_FREQUENCY[ab.trigger]
  // shop-trigger limits are per turn (they recur every turn); battle-trigger limits are per fight
  if (ab.limit !== undefined) freq = ab.trigger === 'onReroll' ? Math.min(freq, 1.5 * ab.limit) : Math.min(freq, ab.limit)
  if (ab.ifTribe) freq *= 0.6
  const permanence = ab.effect.kind === 'buff' && ab.effect.permanent ? PERMANENT_BATTLE_BUFF : PERMANENCE[ab.trigger]
  return effectValue(ab.effect, ab, content) * freq * permanence
}

function cardStatValue(card: CardDef): number {
  const kw = (card.keywords ?? []).reduce((s, k) => s + keywordValue(k, card.attack, card.health, card.tier), 0)
  return card.attack + card.health + kw
}

/** Total static value of a card as printed. */
export function cardValue(card: CardDef, content?: ContentIndex): number {
  return cardStatValue(card) + (card.abilities ?? []).reduce((s, ab) => s + abilityValue(ab, content), 0)
}

/** Value of a unit instance as it currently stands (includes buffs, Gilded/Diamond abilities). */
export function unitValue(u: UnitInstance, content: ContentIndex): number {
  const card = getCard(content, u.cardId)
  const kw = u.keywords.reduce((s, k) => s + keywordValue(k, u.attack, u.health, card.tier), 0)
  const abil = (card.abilities ?? []).reduce((s, ab) => s + abilityValue(ab, content), 0) * abilityMult(u)
  return u.attack + u.health + kw + abil
}

export interface AuditRow {
  id: string
  name: string
  tribe: string
  tier: number
  value: number
  budget: number
  ratio: number
  flag: 'over' | 'under' | null
}

export function auditCards(content: ContentIndex, tolerance = BUDGET_TOLERANCE): AuditRow[] {
  return Object.values(content.cards)
    .filter((c) => !c.token)
    .map((c) => {
      const value = cardValue(c, content)
      const budget = TIER_BUDGET[c.tier]
      const ratio = value / budget
      const flag = ratio > 1 + tolerance ? 'over' : ratio < 1 - tolerance ? 'under' : null
      return { id: c.id, name: c.name, tribe: c.tribe, tier: c.tier, value: Math.round(value * 10) / 10, budget, ratio, flag }
    })
}
