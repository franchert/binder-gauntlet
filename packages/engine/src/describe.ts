// Human-readable card text generated from ability data, so text can never drift from behaviour.

import { SHOP_TRIGGERS, type Ability, type CardDef, type ContentIndex, type Keyword, type Selector, type Trigger } from './types'

export const KEYWORD_LABEL: Record<Keyword, string> = {
  guard: 'Guard',
  ward: 'Ward',
  ranged: 'Ranged',
  cleave: 'Cleave',
  pierce: 'Pierce',
  venom: 'Venom',
  twinStrike: 'Twin Strike',
  rebirth: 'Rebirth',
  lunge: 'Lunge',
  hunter: 'Hunter',
  wild: 'Wild',
  infiltrate: 'Infiltrate',
  banish: 'Banish',
}

export const KEYWORD_HELP: Record<Keyword, string> = {
  guard: 'Enemies must attack this first while it is in the front row.',
  ward: 'Blocks the first instance of damage.',
  ranged: 'Attacks from any row and takes no retaliation.',
  cleave: 'Also hits the enemies beside its target.',
  pierce: 'Excess damage carries into the unit behind.',
  venom: 'Destroys any unit it damages with an attack.',
  twinStrike: 'Attacks twice.',
  rebirth: 'Returns once with 1 health and the attack it started the battle with.',
  lunge: 'Attacks the backmost enemy in its lane.',
  hunter: 'Attacks the enemy with the lowest health.',
  wild: 'Attacks a random enemy.',
  infiltrate: 'Ignores Guard when choosing a target.',
  banish: "Units it kills don't Rebirth or trigger On Death.",
}

export const TRIGGER_LABEL: Record<Trigger, string> = {
  onPlay: 'On Play',
  endOfTurn: 'End of Turn',
  onSell: 'On Sell',
  onAllySummoned: 'Ally Joins',
  onReroll: 'On Reroll',
  startOfBattle: 'Start of Battle',
  onAttack: 'On Attack',
  onHurt: 'On Hurt',
  onDeath: 'On Death',
  onAllyDeath: 'Ally Dies',
  onKill: 'On Kill',
  onEnemySummoned: 'Enemy Summoned',
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const plural = (name: string) => (name.endsWith('f') ? `${name.slice(0, -1)}ves` : name.endsWith('s') ? name : `${name}s`)
const tribeName = (t?: string) => (t ? cap(t) : '')

function selectorText(sel: Selector | undefined, fallback: Selector['kind']): string {
  const kind = sel?.kind ?? fallback
  const tribe = sel?.tribe ? `${tribeName(sel.tribe)} ` : ''
  const n = sel?.count ?? 1
  switch (kind) {
    case 'self':
      return 'this'
    case 'adjacent':
      return `adjacent ${tribe}allies`
    case 'lane':
      return `${tribe}allies in this lane`
    case 'row':
      return `${tribe}allies in this row`
    case 'randomAlly':
      return n === 1 ? `a random ${tribe}ally` : `${n} random ${tribe}allies`
    case 'allAllies':
      return `all other ${tribe}allies`
    case 'randomEnemy':
      return n === 1 ? 'a random enemy' : `${n} random enemies`
    case 'allEnemies':
      return 'all enemies'
    case 'frontEnemy':
      return 'the enemy in front'
    case 'attacker':
      return 'the attacker'
    case 'summoned':
      return 'it'
  }
}

/** `m` = ability multiplier of the unit's rank (1 plain, 2 Gilded, 3 Diamond; see `abilityMult`). */
export function describeAbility(ab: Ability, content?: ContentIndex, m = 1): string {
  const eff = ab.effect
  let body: string
  switch (eff.kind) {
    case 'buff': {
      const who = selectorText(ab.target, 'self')
      const stats = `+${eff.attack * m}/+${eff.health * m}`
      body = who === 'this' ? `Gain ${stats}` : `Give ${who} ${stats}`
      if (eff.permanent) body += ' permanently'
      break
    }
    case 'damage':
      body = `Deal ${eff.amount * m} damage to ${selectorText(ab.target, 'randomEnemy')}`
      break
    case 'summon': {
      const name = content?.cards[eff.cardId]?.name ?? eff.cardId
      const c = eff.count * m
      const card = content?.cards[eff.cardId]
      const stats = card ? ` (${card.attack}/${card.health})` : ''
      body = `Summon ${c === 1 ? 'a' : c} ${c === 1 ? name : plural(name)}${stats}`
      break
    }
    case 'grantKeyword': {
      const who = selectorText(ab.target, 'self')
      body = who === 'this' ? `Gain ${KEYWORD_LABEL[eff.keyword]}` : `Give ${who} ${KEYWORD_LABEL[eff.keyword]}`
      break
    }
    case 'removeKeyword': {
      const label = KEYWORD_LABEL[eff.keyword]
      body = `Remove ${label} from ${selectorText(ab.target, 'randomEnemy')} with ${label}`
      break
    }
    case 'gainGold':
      body = `Gain ${eff.amount * m} gold`
      break
    case 'addCard':
      body = `Add ${m === 1 ? 'a random' : `${m} random`} ${eff.tribe ? `${tribeName(eff.tribe)} ` : ''}${m === 1 ? 'card' : 'cards'} to your hand`
      break
  }
  const cond = ab.ifTribe && (ab.trigger === 'onAllyDeath' || ab.trigger === 'onAllySummoned')
    ? ` (${tribeName(ab.ifTribe)})`
    : ''
  const isShop = (SHOP_TRIGGERS as readonly Trigger[]).includes(ab.trigger)
  const limit = ab.limit ? ` (${ab.limit}×${isShop ? ' per turn' : ''})` : ''
  return `${TRIGGER_LABEL[ab.trigger]}${cond}: ${body}.${limit}`
}

export function describeCard(card: CardDef, content?: ContentIndex, m = 1): string[] {
  const lines: string[] = []
  if (card.keywords?.length) lines.push(card.keywords.map((k) => KEYWORD_LABEL[k]).join(', '))
  for (const ab of card.abilities ?? []) lines.push(describeAbility(ab, content, m))
  return lines
}
