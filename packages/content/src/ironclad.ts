import type { CardDef } from '@bg/engine'

// Ironclad — Guard and Ward walls, positional End of Turn scaling, one big unit.
export const IRONCLAD: CardDef[] = [
  { id: 'ic-rivet-guard', name: 'Rivet Guard', tribe: 'ironclad', tier: 1, attack: 1, health: 3, keywords: ['guard'] },
  {
    id: 'ic-tinkerer', name: 'Tinkerer', tribe: 'ironclad', tier: 1, attack: 1, health: 3,
    abilities: [{ trigger: 'onPlay', target: { kind: 'randomAlly' }, effect: { kind: 'buff', attack: 1, health: 1 } }],
  },
  { id: 'ic-bulwark', name: 'Bulwark', tribe: 'ironclad', tier: 2, attack: 1, health: 3, keywords: ['guard', 'ward'] },
  {
    id: 'ic-forge-hand', name: 'Forge Hand', tribe: 'ironclad', tier: 2, attack: 1, health: 2,
    abilities: [{ trigger: 'endOfTurn', target: { kind: 'randomAlly', tribe: 'ironclad' }, effect: { kind: 'buff', attack: 2, health: 2 } }],
  },
  {
    id: 'ic-sentinel', name: 'Iron Sentinel', tribe: 'ironclad', tier: 3, attack: 2, health: 7, keywords: ['guard'],
    abilities: [{ trigger: 'onHurt', effect: { kind: 'buff', attack: 2, health: 0 } }],
  },
  {
    id: 'ic-plating-smith', name: 'Plating Smith', tribe: 'ironclad', tier: 3, attack: 3, health: 5,
    abilities: [{ trigger: 'onPlay', target: { kind: 'adjacent', tribe: 'ironclad' }, effect: { kind: 'grantKeyword', keyword: 'ward' } }],
  },
  { id: 'ic-siege-golem', name: 'Siege Golem', tribe: 'ironclad', tier: 4, attack: 5, health: 8, keywords: ['ward'] },
  {
    id: 'ic-foreman', name: 'Foreman', tribe: 'ironclad', tier: 4, attack: 3, health: 6,
    abilities: [{ trigger: 'endOfTurn', target: { kind: 'adjacent', tribe: 'ironclad' }, effect: { kind: 'buff', attack: 2, health: 1 } }],
  },
  // counter (Ironclad ▶ Corsair): punishes melee divers
  {
    id: 'ic-thornplate', name: 'Thornplate', tribe: 'ironclad', tier: 4, attack: 4, health: 9, keywords: ['guard'],
    abilities: [{ trigger: 'onHurt', limit: 3, target: { kind: 'attacker' }, effect: { kind: 'damage', amount: 1 } }],
  },
  { id: 'ic-aegis-engine', name: 'Aegis Engine', tribe: 'ironclad', tier: 5, attack: 6, health: 9, keywords: ['guard', 'ward'] },
  {
    id: 'ic-titan-assembler', name: 'Titan Assembler', tribe: 'ironclad', tier: 5, attack: 3, health: 5,
    abilities: [{ trigger: 'onAllySummoned', ifTribe: 'ironclad', effect: { kind: 'buff', attack: 3, health: 3 } }],
  },
  { id: 'ic-bastion-prime', name: 'Bastion Prime', tribe: 'ironclad', tier: 6, attack: 9, health: 13, keywords: ['guard', 'ward'] },
  {
    id: 'ic-overseer', name: 'Overseer', tribe: 'ironclad', tier: 6, attack: 10, health: 14,
    abilities: [{ trigger: 'startOfBattle', target: { kind: 'lane', tribe: 'ironclad' }, effect: { kind: 'grantKeyword', keyword: 'ward' } }],
  },
]
