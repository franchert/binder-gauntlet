import type { CardDef } from '@bg/engine'

// Restless — Rebirth, snowballing off ally deaths, Ranged casters waiting in the back row.
export const RESTLESS: CardDef[] = [
  { id: 'rs-grave-rat', name: 'Grave Rat', tribe: 'restless', tier: 1, attack: 2, health: 1, keywords: ['rebirth'] },
  {
    id: 'rs-bone-pile', name: 'Bone Pile', tribe: 'restless', tier: 1, attack: 1, health: 1,
    // limit 1: uncapped it reached a median 25 attack by turn 15 in bot runs (docs/design.md §13)
    abilities: [{ trigger: 'onAllyDeath', limit: 1, effect: { kind: 'buff', attack: 1, health: 0, permanent: true } }],
  },
  { id: 'rs-ghoul', name: 'Ghoul', tribe: 'restless', tier: 2, attack: 2, health: 3, keywords: ['rebirth'] },
  {
    id: 'rs-mourning-wraith', name: 'Mourning Wraith', tribe: 'restless', tier: 2, attack: 1, health: 2,
    abilities: [{ trigger: 'onAllyDeath', effect: { kind: 'buff', attack: 1, health: 1 } }],
  },
  {
    id: 'rs-crypt-keeper', name: 'Crypt Keeper', tribe: 'restless', tier: 3, attack: 3, health: 4,
    abilities: [{ trigger: 'onDeath', target: { kind: 'allAllies', tribe: 'restless' }, effect: { kind: 'buff', attack: 1, health: 1 } }],
  },
  {
    id: 'rs-lich-acolyte', name: 'Lich Acolyte', tribe: 'restless', tier: 3, attack: 2, health: 3, keywords: ['ranged'],
    abilities: [{ trigger: 'onAllyDeath', limit: 3, target: { kind: 'randomEnemy' }, effect: { kind: 'damage', amount: 1 } }],
  },
  { id: 'rs-death-knight', name: 'Death Knight', tribe: 'restless', tier: 4, attack: 4, health: 6, keywords: ['rebirth'] },
  {
    id: 'rs-soul-collector', name: 'Soul Collector', tribe: 'restless', tier: 4, attack: 3, health: 4,
    abilities: [{ trigger: 'onAllyDeath', effect: { kind: 'buff', attack: 1, health: 1 } }],
  },
  // counter (Restless ▶ Emberkin): a random venomous bite ignores buff stacks
  { id: 'rs-blight-wisp', name: 'Blight Wisp', tribe: 'restless', tier: 4, attack: 2, health: 5, keywords: ['wild', 'venom'] },
  {
    id: 'rs-bone-dragon', name: 'Bone Dragon', tribe: 'restless', tier: 5, attack: 4, health: 4,
    abilities: [{ trigger: 'onDeath', target: { kind: 'allEnemies' }, effect: { kind: 'damage', amount: 2 } }],
  },
  {
    id: 'rs-necromancer', name: 'Necromancer', tribe: 'restless', tier: 5, attack: 4, health: 6, keywords: ['ranged'],
    abilities: [
      { trigger: 'onAllyDeath', ifTribe: 'restless', limit: 4, target: { kind: 'allAllies', tribe: 'restless' }, effect: { kind: 'buff', attack: 1, health: 0 } },
      { trigger: 'endOfTurn', target: { kind: 'randomAlly', tribe: 'restless' }, effect: { kind: 'buff', attack: 1, health: 1 } },
    ],
  },
  {
    id: 'rs-eternal-king', name: 'Eternal King', tribe: 'restless', tier: 6, attack: 8, health: 8, keywords: ['rebirth'],
    abilities: [{ trigger: 'startOfBattle', target: { kind: 'randomAlly', tribe: 'restless', count: 3 }, effect: { kind: 'grantKeyword', keyword: 'rebirth' } }],
  },
  {
    id: 'rs-harvester', name: 'Soul Harvester', tribe: 'restless', tier: 6, attack: 7, health: 8,
    abilities: [{ trigger: 'onAllyDeath', effect: { kind: 'buff', attack: 2, health: 2 } }],
  },
]
