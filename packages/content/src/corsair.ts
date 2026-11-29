import type { CardDef } from '@bg/engine'

// Corsairs — gold and reroll economy (On Sell / On Play gold, On Reroll growth) and Lunge
// assassins that reach past the front line.
export const CORSAIR: CardDef[] = [
  {
    id: 'cs-deckhand', name: 'Deckhand', tribe: 'corsair', tier: 1, attack: 2, health: 1,
    abilities: [{ trigger: 'onSell', effect: { kind: 'gainGold', amount: 1 } }],
  },
  {
    id: 'cs-lookout', name: 'Lookout', tribe: 'corsair', tier: 1, attack: 1, health: 2,
    abilities: [{ trigger: 'onReroll', limit: 1, effect: { kind: 'buff', attack: 1, health: 1 } }],
  },
  { id: 'cs-cutthroat', name: 'Cutthroat', tribe: 'corsair', tier: 2, attack: 3, health: 2, keywords: ['lunge'] },
  {
    id: 'cs-quartermaster', name: 'Quartermaster', tribe: 'corsair', tier: 2, attack: 1, health: 3,
    abilities: [{ trigger: 'onPlay', effect: { kind: 'gainGold', amount: 1 } }],
  },
  {
    id: 'cs-bosun', name: 'First Mate', tribe: 'corsair', tier: 3, attack: 3, health: 5,
    abilities: [{ trigger: 'onReroll', limit: 2, target: { kind: 'randomAlly', tribe: 'corsair' }, effect: { kind: 'buff', attack: 1, health: 1 } }],
  },
  {
    id: 'cs-powder-monkey', name: 'Powder Monkey', tribe: 'corsair', tier: 3, attack: 3, health: 3,
    abilities: [{ trigger: 'onDeath', target: { kind: 'frontEnemy' }, effect: { kind: 'damage', amount: 3 } }],
  },
  {
    id: 'cs-smuggler', name: 'Smuggler', tribe: 'corsair', tier: 4, attack: 5, health: 8,
    abilities: [{ trigger: 'onPlay', effect: { kind: 'addCard', tribe: 'corsair' } }],
  },
  {
    id: 'cs-buccaneer', name: 'Buccaneer', tribe: 'corsair', tier: 4, attack: 6, health: 9, keywords: ['lunge'],
    abilities: [{ trigger: 'onKill', effect: { kind: 'buff', attack: 2, health: 2 } }],
  },
  // counter (Corsair ▶ Arcanist): dives past Guard wardens onto the casters
  { id: 'cs-sapper', name: 'Sapper', tribe: 'corsair', tier: 4, attack: 6, health: 7, keywords: ['lunge', 'infiltrate'] },
  {
    id: 'cs-dread-captain', name: 'Dread Captain', tribe: 'corsair', tier: 5, attack: 5, health: 7,
    abilities: [{ trigger: 'onReroll', limit: 1, target: { kind: 'randomAlly', tribe: 'corsair', count: 4 }, effect: { kind: 'buff', attack: 1, health: 1 } }],
  },
  { id: 'cs-reaver', name: 'Reaver', tribe: 'corsair', tier: 5, attack: 7, health: 11, keywords: ['lunge', 'cleave'] },
  {
    id: 'cs-pirate-king', name: 'Pirate King', tribe: 'corsair', tier: 6, attack: 9, health: 11, keywords: ['lunge'],
    abilities: [{ trigger: 'onKill', target: { kind: 'allAllies', tribe: 'corsair' }, effect: { kind: 'buff', attack: 2, health: 1 } }],
  },
  {
    id: 'cs-hoard-wyrm', name: 'Hoard Wyrm', tribe: 'corsair', tier: 6, attack: 8, health: 9,
    abilities: [{ trigger: 'onReroll', limit: 2, effect: { kind: 'buff', attack: 2, health: 1 } }],
  },
]
