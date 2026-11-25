// Core data model. Content (cards) is pure data; the engine interprets it.

export const TRIBES = ['wildkin', 'ironclad', 'restless', 'emberkin', 'corsair', 'arcanist'] as const
export type Tribe = (typeof TRIBES)[number]
export type CardTribe = Tribe | 'neutral'

export const KEYWORDS = [
  'guard', // must be attacked first (while in the front row)
  'ward', // blocks the first instance of damage
  'ranged', // attacks from any row, takes no retaliation
  'cleave', // also hits enemies left/right of the target in the same row
  'pierce', // excess damage carries to the unit behind the target
  'venom', // destroys any unit it damages
  'twinStrike', // attacks twice per activation
  'rebirth', // returns once with 1 health
  'lunge', // targets the backmost enemy in its lane
  'hunter', // targets the lowest-health enemy
  'wild', // targets a random enemy
  'infiltrate', // ignores Guard when choosing a target
  'banish', // units it kills don't Rebirth or fire On Death
] as const
export type Keyword = (typeof KEYWORDS)[number]

export type ShopTrigger = 'onPlay' | 'endOfTurn' | 'onSell' | 'onAllySummoned' | 'onReroll'
export type BattleTrigger = 'startOfBattle' | 'onAttack' | 'onHurt' | 'onDeath' | 'onAllyDeath' | 'onKill' | 'onEnemySummoned'
export type Trigger = ShopTrigger | BattleTrigger
export const SHOP_TRIGGERS: readonly ShopTrigger[] = ['onPlay', 'endOfTurn', 'onSell', 'onAllySummoned', 'onReroll']
export const BATTLE_TRIGGERS: readonly BattleTrigger[] = [
  'startOfBattle',
  'onAttack',
  'onHurt',
  'onDeath',
  'onAllyDeath',
  'onKill',
  'onEnemySummoned', // an enemy unit was summoned mid-battle (Rebirth doesn't count)
]

export type SelectorKind =
  | 'self'
  | 'adjacent' // orthogonal neighbours (up to 4)
  | 'lane' // other allies in the same lane
  | 'row' // other allies in the same row
  | 'randomAlly' // excluding self
  | 'randomEnemy'
  | 'allAllies' // excluding self
  | 'allEnemies'
  | 'frontEnemy' // enemy at the front of the source's lane (nearest lane if empty)
  | 'attacker' // the last enemy that damaged the source (battle only; for On Hurt)
  | 'summoned' // the enemy whose summon fired the trigger (battle only; for Enemy Summoned)

export interface Selector {
  kind: SelectorKind
  /** for random selectors; default 1 */
  count?: number
  /** restrict ally selectors to a tribe */
  tribe?: Tribe
}

export type Effect =
  // permanent (battle triggers only): the gain also stays on the unit after the battle
  // (a summoned token has no unit to keep it)
  | { kind: 'buff'; attack: number; health: number; permanent?: boolean }
  | { kind: 'damage'; amount: number }
  | { kind: 'summon'; cardId: string; count: number }
  | { kind: 'grantKeyword'; keyword: Keyword }
  | { kind: 'removeKeyword'; keyword: Keyword } // battle only: enemy selectors pick among units that have it
  | { kind: 'gainGold'; amount: number } // shop only
  | { kind: 'addCard'; tribe?: Tribe } // shop only: random card of your shop tier or lower to the bench

export interface Ability {
  trigger: Trigger
  effect: Effect
  /** who the effect applies to; ignored for summon / gainGold / addCard */
  target?: Selector
  /** onAllyDeath / onAllySummoned only fire for allies of this tribe */
  ifTribe?: Tribe
  /** max fires per battle (battle triggers) or per turn (shop triggers); default unlimited */
  limit?: number
}

export type Tier = 1 | 2 | 3 | 4 | 5 | 6

export interface CardDef {
  id: string
  name: string
  tribe: CardTribe
  tier: Tier
  attack: number
  health: number
  keywords?: Keyword[]
  abilities?: Ability[]
  /** tokens are summoned only, never offered in the shop */
  token?: boolean
}

/** A unit owned by a player (persists across turns in a run). */
export interface UnitInstance {
  uid: string
  cardId: string
  attack: number
  health: number
  keywords: Keyword[]
  /** true for Gilded and Diamond units */
  gilded: boolean
  /** 3 Gilded copies merged; implies `gilded` */
  diamond?: boolean
}

/** 0 = plain, 1 = Gilded, 2 = Diamond */
export type Rank = 0 | 1 | 2
export const STAT_MULT: Record<Rank, number> = { 0: 1, 1: 2, 2: 4 }
export const ABILITY_MULT: Record<Rank, number> = { 0: 1, 1: 2, 2: 3 }

export const rankOf = (u: { gilded: boolean; diamond?: boolean }): Rank => (u.diamond ? 2 : u.gilded ? 1 : 0)
/** printed stats × this = the unit's base stats (1 / 2 / 4) */
export const statMult = (u: { gilded: boolean; diamond?: boolean }): number => STAT_MULT[rankOf(u)]
/** ability magnitudes × this (1 / 2 / 3) */
export const abilityMult = (u: { gilded: boolean; diamond?: boolean }): number => ABILITY_MULT[rankOf(u)]

/** 9 cells, index = row * 3 + lane. Row 0 = front, row 2 = back. Lane 0 = left. */
export type Board = (UnitInstance | null)[]

export interface ContentIndex {
  version: string
  cards: Record<string, CardDef>
  /** shop-eligible (non-token) cards grouped by tier 1..6 */
  byTier: Record<number, CardDef[]>
}

export function buildContentIndex(version: string, cards: CardDef[]): ContentIndex {
  const map: Record<string, CardDef> = {}
  const byTier: Record<number, CardDef[]> = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] }
  for (const card of cards) {
    if (map[card.id]) throw new Error(`Duplicate card id: ${card.id}`)
    map[card.id] = card
    if (!card.token) byTier[card.tier].push(card)
  }
  for (const card of cards) {
    for (const ab of card.abilities ?? []) {
      if (ab.effect.kind === 'summon' && !map[ab.effect.cardId]) {
        throw new Error(`${card.id} summons unknown card ${ab.effect.cardId}`)
      }
    }
  }
  return { version, cards: map, byTier }
}

export function getCard(content: ContentIndex, cardId: string): CardDef {
  const card = content.cards[cardId]
  if (!card) throw new Error(`Unknown card: ${cardId}`)
  return card
}

let uidCounter = 0
/** Creates a fresh unit from a card definition. `uidPrefix` keeps uids deterministic per run. */
export function makeUnit(card: CardDef, uid?: string, rank: Rank = 0): UnitInstance {
  const mult = STAT_MULT[rank]
  const unit: UnitInstance = {
    uid: uid ?? `u${(uidCounter += 1)}`,
    cardId: card.id,
    attack: card.attack * mult,
    health: card.health * mult,
    keywords: [...(card.keywords ?? [])],
    gilded: rank >= 1,
  }
  if (rank === 2) unit.diamond = true
  return unit
}
