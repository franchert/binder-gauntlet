import { describe, expect, it } from 'vitest'
import {
  buildContentIndex,
  createRng,
  emptyBoard,
  makeUnit,
  simulateBattle,
  type BattleEvent,
  type Board,
  type CardDef,
  type UnitInstance,
} from '../src'

const cards: CardDef[] = [
  { id: 'grunt', name: 'Grunt', tribe: 'neutral', tier: 1, attack: 2, health: 3 },
  { id: 'brick', name: 'Brick', tribe: 'neutral', tier: 1, attack: 1, health: 20 },
  { id: 'wall', name: 'Wall', tribe: 'ironclad', tier: 1, attack: 1, health: 10, keywords: ['guard'] },
  { id: 'pebble', name: 'Pebble', tribe: 'neutral', tier: 1, attack: 0, health: 5 },
  { id: 'archer', name: 'Archer', tribe: 'arcanist', tier: 1, attack: 3, health: 2, keywords: ['ranged'] },
  { id: 'shield', name: 'Shield', tribe: 'ironclad', tier: 1, attack: 1, health: 1, keywords: ['ward'] },
  { id: 'phoenix', name: 'Phoenix', tribe: 'restless', tier: 2, attack: 2, health: 1, keywords: ['rebirth'] },
  { id: 'snake', name: 'Snake', tribe: 'wildkin', tier: 2, attack: 1, health: 1, keywords: ['venom'] },
  { id: 'lancer', name: 'Lancer', tribe: 'neutral', tier: 2, attack: 10, health: 10, keywords: ['pierce'] },
  { id: 'sweeper', name: 'Sweeper', tribe: 'neutral', tier: 2, attack: 2, health: 10, keywords: ['cleave'] },
  { id: 'twin', name: 'Twin', tribe: 'neutral', tier: 2, attack: 1, health: 10, keywords: ['twinStrike'] },
  { id: 'pup', name: 'Pup', tribe: 'wildkin', tier: 1, attack: 1, health: 1, token: true },
  { id: 'sapper', name: 'Sapper', tribe: 'corsair', tier: 4, attack: 3, health: 10, keywords: ['lunge', 'infiltrate'] },
  { id: 'diver', name: 'Diver', tribe: 'corsair', tier: 4, attack: 3, health: 10, keywords: ['lunge'] },
  { id: 'ash', name: 'Ash', tribe: 'emberkin', tier: 4, attack: 10, health: 30, keywords: ['banish'] },
  {
    id: 'scorch', name: 'Scorch', tribe: 'emberkin', tier: 4, attack: 1, health: 30,
    abilities: [{ trigger: 'onEnemySummoned', target: { kind: 'summoned' }, effect: { kind: 'damage', amount: 2 } }],
  },
  {
    id: 'thorny', name: 'Thorny', tribe: 'ironclad', tier: 4, attack: 0, health: 30,
    abilities: [{ trigger: 'onHurt', limit: 3, target: { kind: 'attacker' }, effect: { kind: 'damage', amount: 2 } }],
  },
  {
    id: 'dispel', name: 'Dispel', tribe: 'arcanist', tier: 4, attack: 1, health: 5, keywords: ['ranged'],
    abilities: [{ trigger: 'startOfBattle', target: { kind: 'randomEnemy', count: 2 }, effect: { kind: 'removeKeyword', keyword: 'ward' } }],
  },
  {
    id: 'mother',
    name: 'Mother',
    tribe: 'wildkin',
    tier: 1,
    attack: 1,
    health: 1,
    abilities: [{ trigger: 'onDeath', effect: { kind: 'summon', cardId: 'pup', count: 2 } }],
  },
  {
    id: 'mourner',
    name: 'Mourner',
    tribe: 'restless',
    tier: 2,
    attack: 1,
    health: 10,
    abilities: [{ trigger: 'onAllyDeath', effect: { kind: 'buff', attack: 2, health: 0 } }],
  },
  {
    id: 'scavenger', name: 'Scavenger', tribe: 'restless', tier: 1, attack: 1, health: 30,
    abilities: [{ trigger: 'onAllyDeath', effect: { kind: 'buff', attack: 1, health: 0, permanent: true } }],
  },
  {
    id: 'cheer', name: 'Cheer', tribe: 'neutral', tier: 1, attack: 0, health: 30,
    abilities: [{ trigger: 'onAllyDeath', target: { kind: 'allAllies' }, effect: { kind: 'buff', attack: 0, health: 1, permanent: true } }],
  },
  {
    id: 'bomber',
    name: 'Bomber',
    tribe: 'neutral',
    tier: 2,
    attack: 0,
    health: 3,
    abilities: [{ trigger: 'startOfBattle', effect: { kind: 'damage', amount: 1 }, target: { kind: 'allEnemies' } }],
  },
]
const content = buildContentIndex('test', cards)

function board(spec: Record<number, string>): Board {
  const b = emptyBoard<UnitInstance>()
  for (const [cell, id] of Object.entries(spec)) b[Number(cell)] = makeUnit(content.cards[id], `${id}@${cell}`)
  return b
}

const of = <T extends BattleEvent['t']>(events: BattleEvent[], t: T) =>
  events.filter((e): e is Extract<BattleEvent, { t: T }> => e.t === t)

describe('combat', () => {
  it('is deterministic for a given seed', () => {
    const a = board({ 0: 'grunt', 1: 'mother', 2: 'archer', 4: 'phoenix' })
    const b = board({ 0: 'wall', 1: 'snake', 5: 'sweeper', 8: 'archer' })
    const r1 = simulateBattle(a, b, content, createRng('seed'))
    const r2 = simulateBattle(a, b, content, createRng('seed'))
    expect(r1.events).toEqual(r2.events)
    expect(r1.winner).toEqual(r2.winner)
  })

  it('does not mutate the input boards', () => {
    const a = board({ 0: 'grunt' })
    const b = board({ 0: 'grunt' })
    const before = JSON.stringify([a, b])
    simulateBattle(a, b, content, createRng(1))
    expect(JSON.stringify([a, b])).toBe(before)
  })

  it('collapses lanes forward before the battle', () => {
    const r = simulateBattle(board({ 6: 'grunt' }), board({ 0: 'pebble' }), content, createRng(1))
    const begin = of(r.events, 'begin')[0]
    expect(begin.units.find((u) => u.side === 0)?.cell).toBe(0)
  })

  it('the side with more units goes first', () => {
    const r = simulateBattle(board({ 0: 'grunt' }), board({ 0: 'grunt', 1: 'grunt' }), content, createRng(1))
    expect(of(r.events, 'begin')[0].first).toBe(1)
  })

  it('Guard in the front row forces targeting across lanes', () => {
    const r = simulateBattle(board({ 0: 'grunt', 1: 'grunt', 2: 'grunt' }), board({ 0: 'brick', 2: 'wall' }), content, createRng(3))
    const attacksByA = of(r.events, 'attack').filter((e) => e.id.startsWith('A'))
    expect(attacksByA.length).toBeGreaterThan(0)
    // until the wall dies, every A attack targets it
    const wallDeath = r.events.findIndex((e) => e.t === 'death' && e.id === 'B2')
    const before = r.events.slice(0, wallDeath === -1 ? undefined : wallDeath)
    for (const e of of(before, 'attack').filter((x) => x.id.startsWith('A'))) expect(e.target).toBe('B2')
  })

  it('only the lane front attacks unless Ranged; Ranged takes no retaliation', () => {
    const r = simulateBattle(board({ 0: 'pebble', 3: 'grunt', 6: 'archer' }), board({ 0: 'brick' }), content, createRng(1))
    const pebbleDeath = r.events.findIndex((e) => e.t === 'death' && e.id === 'A0')
    const attackers = new Set(of(r.events.slice(0, pebbleDeath), 'attack').filter((e) => e.id.startsWith('A')).map((e) => e.id))
    expect(attackers.has('A3')).toBe(false) // grunt waits behind the pebble until it dies
    expect(attackers.has('A6')).toBe(true) // archer fires from the back
    const archerHits = of(r.events, 'damage').filter((e) => e.id === 'A6')
    expect(archerHits.length).toBe(0)
  })

  it('Ward blocks the first instance of damage', () => {
    const r = simulateBattle(board({ 0: 'shield' }), board({ 0: 'grunt' }), content, createRng(1))
    expect(of(r.events, 'ward').some((e) => e.id === 'A0')).toBe(true)
  })

  it('Rebirth returns once with 1 health', () => {
    const r = simulateBattle(board({ 0: 'phoenix' }), board({ 0: 'brick' }), content, createRng(1))
    const reb = of(r.events, 'rebirth')
    expect(reb).toHaveLength(1)
    expect(reb[0]).toMatchObject({ id: 'A0', health: 1 })
    expect(of(r.events, 'death').filter((e) => e.id === 'A0')).toHaveLength(2)
  })

  it('Rebirth keeps the attack the unit started the battle with (shop buffs survive)', () => {
    const a = board({ 0: 'phoenix' })
    a[0]!.attack = 7 // permanent shop buffs
    const r = simulateBattle(a, board({ 0: 'brick' }), content, createRng(1))
    expect(of(r.events, 'rebirth')[0]).toMatchObject({ id: 'A0', attack: 7, health: 1 })
  })

  it('Infiltrate ignores Guard (a plain Lunge unit is pulled onto the Guard)', () => {
    const enemy = () => board({ 0: 'grunt', 3: 'pebble', 1: 'wall' })
    const firstTarget = (id: string) => {
      const r = simulateBattle(board({ 0: id }), enemy(), content, createRng(2))
      return of(r.events, 'attack').find((e) => e.id === 'A0')?.target
    }
    expect(firstTarget('diver')).toBe('B1') // Guard wall forces the target
    expect(firstTarget('sapper')).toBe('B3') // backmost in its lane, past the Guard
  })

  it('Banish: units it kills neither Rebirth nor fire On Death', () => {
    const r = simulateBattle(board({ 0: 'ash' }), board({ 0: 'mother', 1: 'phoenix' }), content, createRng(1))
    expect(of(r.events, 'death').map((e) => e.id).sort()).toEqual(['B0', 'B1'])
    expect(of(r.events, 'summon')).toHaveLength(0)
    expect(of(r.events, 'rebirth')).toHaveLength(0)
    expect(r.winner).toBe(0)
  })

  it('Enemy Summoned hits each unit the enemy summons, but not Rebirth or own summons', () => {
    const r = simulateBattle(board({ 0: 'scorch', 1: 'mother' }), board({ 0: 'mother', 1: 'phoenix' }), content, createRng(1))
    const enemySummons = of(r.events, 'summon').filter((e) => e.unit.id.startsWith('B'))
    const fires = r.events.filter((e) => e.t === 'trigger' && e.id === 'A0' && e.trigger === 'onEnemySummoned')
    expect(enemySummons.length).toBeGreaterThan(0)
    expect(fires).toHaveLength(enemySummons.length) // own summons (side A's Mother) don't fire it
    for (const s of enemySummons) {
      expect(of(r.events, 'damage').some((e) => e.id === s.unit.id && e.source === 'A0' && e.amount === 2)).toBe(true)
    }
    expect(of(r.events, 'rebirth').length).toBeGreaterThan(0) // the phoenix still came back, unscorched
  })

  it('the attacker selector hits whoever hurt the unit, up to the ability limit', () => {
    const r = simulateBattle(board({ 0: 'thorny' }), board({ 0: 'brick' }), content, createRng(1))
    const thorns = of(r.events, 'damage').filter((e) => e.source === 'A0' && e.id === 'B0')
    expect(thorns).toHaveLength(3)
    expect(thorns.every((e) => e.amount === 2)).toBe(true)
  })

  it('removeKeyword strips Ward only from enemies that have it', () => {
    const r = simulateBattle(board({ 6: 'dispel' }), board({ 0: 'shield', 1: 'grunt', 2: 'shield' }), content, createRng(1))
    const stripped = of(r.events, 'unkeyword')
    expect(stripped.map((e) => e.id).sort()).toEqual(['B0', 'B2'])
    expect(stripped.every((e) => e.keyword === 'ward')).toBe(true)
    expect(of(r.events, 'ward')).toHaveLength(0) // no Ward left to block anything
  })

  it('permanent buffs are reported per board unit; plain buffs and summoned tokens keep nothing', () => {
    // A's Mother dies (Scavenger +1 permanent, Mourner +2 for this fight only) and its Pups die too
    const r = simulateBattle(board({ 0: 'mother', 1: 'scavenger', 2: 'mourner' }), board({ 0: 'lancer' }), content, createRng(1))
    const deaths = of(r.events, 'death').filter((e) => e.id.startsWith('A')).length
    expect(deaths).toBeGreaterThan(1)
    const kept = r.permanent[0]
    expect(kept.map((g) => g.uid)).toEqual(['scavenger@1'])
    const scav = kept[0]
    const scavFires = of(r.events, 'buff').filter((e) => e.id === 'A1' && e.permanent).length
    expect(scav.attack).toBe(scavFires)
    expect(scav.health).toBe(0)
    expect(r.permanent[1]).toEqual([])
    expect(of(r.events, 'buff').some((e) => e.id === 'A2' && e.permanent)).toBe(false) // Mourner's buff is battle-only
  })

  it('permanent buffs on allies skip summoned tokens', () => {
    const r = simulateBattle(board({ 0: 'mother', 1: 'cheer', 2: 'mother' }), board({ 0: 'lancer' }), content, createRng(2))
    expect(r.permanent[0].every((g) => !g.uid.startsWith('pup'))).toBe(true)
    expect(r.permanent[0].every((g) => g.uid.includes('@'))).toBe(true)
  })

  it('On Death summons appear where the unit died', () => {
    const r = simulateBattle(board({ 0: 'mother' }), board({ 0: 'brick' }), content, createRng(1))
    const summons = of(r.events, 'summon')
    expect(summons).toHaveLength(2)
    expect(summons[0].unit.cell).toBe(0)
    expect(summons[1].unit.cell).toBe(3)
  })

  it('Ally Dies triggers buff surviving allies', () => {
    const r = simulateBattle(board({ 0: 'grunt', 1: 'mourner' }), board({ 0: 'lancer', 1: 'brick' }), content, createRng(2))
    expect(of(r.events, 'buff').some((e) => e.id === 'A1')).toBe(true)
  })

  it('Venom destroys any unit it damages', () => {
    const r = simulateBattle(board({ 0: 'snake' }), board({ 0: 'brick' }), content, createRng(1))
    expect(of(r.events, 'death').some((e) => e.id === 'B0')).toBe(true)
  })

  it('Pierce carries excess damage to the unit behind', () => {
    const r = simulateBattle(board({ 0: 'lancer', 1: 'pebble', 2: 'pebble' }), board({ 0: 'grunt', 3: 'grunt' }), content, createRng(1))
    const firstAttack = r.events.findIndex((e) => e.t === 'attack' && e.id === 'A0')
    const after = r.events.slice(firstAttack)
    expect(of(after, 'damage').some((e) => e.id === 'B3' && e.amount === 7)).toBe(true)
  })

  it('Cleave also hits enemies beside the target', () => {
    const r = simulateBattle(board({ 1: 'sweeper' }), board({ 0: 'brick', 1: 'brick', 2: 'brick' }), content, createRng(1))
    const firstAttack = r.events.findIndex((e) => e.t === 'attack' && e.id === 'A1')
    const hit = new Set(of(r.events.slice(firstAttack, firstAttack + 6), 'damage').map((e) => e.id))
    expect(hit).toEqual(new Set(['B0', 'B1', 'B2', 'A1']))
  })

  it('Twin Strike attacks twice per activation', () => {
    const r = simulateBattle(board({ 0: 'twin' }), board({ 0: 'pebble' }), content, createRng(1))
    expect(of(r.events, 'attack').slice(0, 2).every((e) => e.id === 'A0')).toBe(true)
  })

  it('Start of Battle effects resolve before attacks', () => {
    const r = simulateBattle(board({ 0: 'bomber', 1: 'grunt' }), board({ 0: 'snake', 1: 'pup' }), content, createRng(1))
    const firstAttack = r.events.findIndex((e) => e.t === 'attack')
    expect(of(r.events.slice(0, firstAttack), 'death').map((e) => e.id).sort()).toEqual(['B0', 'B1'])
    expect(r.winner).toBe(0)
  })

  it('ends in a draw when neither side can deal damage', () => {
    const r = simulateBattle(board({ 0: 'pebble' }), board({ 0: 'pebble' }), content, createRng(1))
    expect(r.winner).toBe('draw')
  })

  it('reports margin as surviving tiers', () => {
    const r = simulateBattle(board({ 0: 'lancer', 1: 'grunt' }), board({ 0: 'pup' }), content, createRng(1))
    expect(r.winner).toBe(0)
    expect(r.margin).toBe(3)
  })
})
