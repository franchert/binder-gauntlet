import type { CardDef } from '@bg/engine'

// Wildkin — go wide: On Death summons, payoffs when allies die.
export const WILDKIN: CardDef[] = [
  { id: 'wk-cub', name: 'Cub', tribe: 'wildkin', tier: 1, attack: 1, health: 1, token: true },
  { id: 'wk-wolf', name: 'Wolf', tribe: 'wildkin', tier: 3, attack: 3, health: 3, token: true },
  { id: 'wk-bear', name: 'Cave Bear', tribe: 'wildkin', tier: 6, attack: 6, health: 6, token: true },

  // Display names were swapped after release (Den Mother ↔ Burrow Rat, Den Matron ↔ Warren Keeper);
  // ids stay as-is because saved runs and ghosts.json are keyed by them.
  {
    id: 'wk-den-mother', name: 'Burrow Rat', tribe: 'wildkin', tier: 1, attack: 1, health: 2,
    abilities: [{ trigger: 'onDeath', effect: { kind: 'summon', cardId: 'wk-cub', count: 1 } }],
  },
  {
    id: 'wk-burrow-rat', name: 'Den Mother', tribe: 'wildkin', tier: 1, attack: 1, health: 1,
    abilities: [{ trigger: 'onDeath', effect: { kind: 'summon', cardId: 'wk-cub', count: 2 } }],
  },
  {
    id: 'wk-howler', name: 'Howler', tribe: 'wildkin', tier: 2, attack: 2, health: 3,
    abilities: [{ trigger: 'onAllyDeath', ifTribe: 'wildkin', effect: { kind: 'buff', attack: 1, health: 1 } }],
  },
  {
    id: 'wk-warren-keeper', name: 'Den Matron', tribe: 'wildkin', tier: 2, attack: 2, health: 2,
    abilities: [{ trigger: 'onDeath', effect: { kind: 'summon', cardId: 'wk-cub', count: 2 } }],
  },
  {
    id: 'wk-pack-alpha', name: 'Pack Alpha', tribe: 'wildkin', tier: 3, attack: 4, health: 5,
    abilities: [{ trigger: 'onPlay', target: { kind: 'adjacent', tribe: 'wildkin' }, effect: { kind: 'buff', attack: 2, health: 2 } }],
  },
  {
    id: 'wk-den-matron', name: 'Warren Keeper', tribe: 'wildkin', tier: 3, attack: 2, health: 3,
    abilities: [{ trigger: 'onDeath', effect: { kind: 'summon', cardId: 'wk-wolf', count: 1 } }],
  },
  {
    id: 'wk-elder-stag', name: 'Elder Stag', tribe: 'wildkin', tier: 4, attack: 2, health: 4,
    abilities: [
      { trigger: 'onAllyDeath', ifTribe: 'wildkin', target: { kind: 'allAllies', tribe: 'wildkin' }, effect: { kind: 'buff', attack: 1, health: 1 } },
    ],
  },
  {
    id: 'wk-brood-queen', name: 'Brood Queen', tribe: 'wildkin', tier: 4, attack: 1, health: 3,
    abilities: [{ trigger: 'onDeath', effect: { kind: 'summon', cardId: 'wk-wolf', count: 2 } }],
  },
  // counter (Wildkin ▶ Restless): its pack's kills stay dead — no Rebirth, no On Death
  {
    id: 'wk-stalker', name: 'Stalker', tribe: 'wildkin', tier: 4, attack: 5, health: 7, keywords: ['hunter', 'banish'],
    abilities: [
      { trigger: 'onKill', limit: 3, effect: { kind: 'buff', attack: 1, health: 1 } },
      { trigger: 'startOfBattle', target: { kind: 'adjacent', tribe: 'wildkin' }, effect: { kind: 'grantKeyword', keyword: 'banish' } },
    ],
  },
  {
    id: 'wk-thunder-bison', name: 'Thunder Bison', tribe: 'wildkin', tier: 5, attack: 4, health: 7, keywords: ['cleave'],
  },
  {
    id: 'wk-great-mother', name: 'Great Mother', tribe: 'wildkin', tier: 5, attack: 5, health: 8,
    abilities: [{ trigger: 'onAllyDeath', ifTribe: 'wildkin', limit: 3, effect: { kind: 'summon', cardId: 'wk-wolf', count: 1 } }],
  },
  {
    id: 'wk-behemoth', name: 'Primal Behemoth', tribe: 'wildkin', tier: 6, attack: 8, health: 9,
    abilities: [{ trigger: 'onDeath', effect: { kind: 'summon', cardId: 'wk-bear', count: 1 } }],
  },
  {
    id: 'wk-wild-heart', name: 'Wild Heart', tribe: 'wildkin', tier: 6, attack: 6, health: 8,
    abilities: [
      { trigger: 'onAllyDeath', ifTribe: 'wildkin', target: { kind: 'allAllies', tribe: 'wildkin' }, effect: { kind: 'buff', attack: 2, health: 1 } },
    ],
  },
]
