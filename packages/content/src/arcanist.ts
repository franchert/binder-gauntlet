import type { CardDef } from '@bg/engine'

// Arcanists — a Ranged back row that pings On Attack, with Guard wardens holding the front.
export const ARCANIST: CardDef[] = [
  { id: 'ar-apprentice', name: 'Apprentice', tribe: 'arcanist', tier: 1, attack: 1, health: 2, keywords: ['ranged'] },
  {
    id: 'ar-spark-adept', name: 'Spark Adept', tribe: 'arcanist', tier: 1, attack: 2, health: 1,
    abilities: [{ trigger: 'startOfBattle', target: { kind: 'randomEnemy' }, effect: { kind: 'damage', amount: 1 } }],
  },
  {
    id: 'ar-hexer', name: 'Hexer', tribe: 'arcanist', tier: 2, attack: 2, health: 2, keywords: ['ranged'],
    abilities: [{ trigger: 'onAttack', target: { kind: 'randomEnemy' }, effect: { kind: 'damage', amount: 1 } }],
  },
  {
    id: 'ar-runescribe', name: 'Runescribe', tribe: 'arcanist', tier: 2, attack: 2, health: 3,
    abilities: [{ trigger: 'onPlay', target: { kind: 'adjacent', tribe: 'arcanist' }, effect: { kind: 'grantKeyword', keyword: 'ranged' } }],
  },
  {
    id: 'ar-pyromancer', name: 'Pyromancer', tribe: 'arcanist', tier: 3, attack: 4, health: 4, keywords: ['ranged'],
    abilities: [{ trigger: 'onAttack', target: { kind: 'randomEnemy', count: 2 }, effect: { kind: 'damage', amount: 1 } }],
  },
  {
    id: 'ar-arcane-warden', name: 'Arcane Warden', tribe: 'arcanist', tier: 3, attack: 2, health: 6, keywords: ['guard'],
    abilities: [{ trigger: 'startOfBattle', target: { kind: 'adjacent', tribe: 'arcanist' }, effect: { kind: 'grantKeyword', keyword: 'ward' } }],
  },
  {
    id: 'ar-archmage', name: 'Archmage', tribe: 'arcanist', tier: 4, attack: 5, health: 6, keywords: ['ranged'],
    abilities: [{ trigger: 'onAttack', target: { kind: 'randomEnemy' }, effect: { kind: 'damage', amount: 2 } }],
  },
  {
    id: 'ar-lorekeeper', name: 'Lorekeeper', tribe: 'arcanist', tier: 4, attack: 5, health: 7,
    abilities: [{ trigger: 'onPlay', target: { kind: 'allAllies', tribe: 'arcanist' }, effect: { kind: 'buff', attack: 1, health: 2 } }],
  },
  // counter (Arcanist ▶ Ironclad): strips Ward walls before the first swing
  {
    id: 'ar-dispeller', name: 'Dispeller', tribe: 'arcanist', tier: 4, attack: 3, health: 6, keywords: ['ranged'],
    abilities: [{ trigger: 'startOfBattle', target: { kind: 'randomEnemy', count: 2 }, effect: { kind: 'removeKeyword', keyword: 'ward' } }],
  },
  {
    id: 'ar-storm-weaver', name: 'Storm Weaver', tribe: 'arcanist', tier: 5, attack: 6, health: 9, keywords: ['ranged'],
    abilities: [{ trigger: 'onAttack', target: { kind: 'allEnemies' }, effect: { kind: 'damage', amount: 1 } }],
  },
  { id: 'ar-spellblade', name: 'Spellblade', tribe: 'arcanist', tier: 5, attack: 7, health: 8, keywords: ['twinStrike'] },
  {
    id: 'ar-grand-magus', name: 'Grand Magus', tribe: 'arcanist', tier: 6, attack: 4, health: 10, keywords: ['ranged'],
    abilities: [{ trigger: 'onAttack', target: { kind: 'randomEnemy', count: 2 }, effect: { kind: 'damage', amount: 2 } }],
  },
  {
    id: 'ar-ley-titan', name: 'Ley Titan', tribe: 'arcanist', tier: 6, attack: 6, health: 8, keywords: ['guard'],
    abilities: [{ trigger: 'endOfTurn', target: { kind: 'allAllies', tribe: 'arcanist' }, effect: { kind: 'buff', attack: 1, health: 0 } }],
  },
]
