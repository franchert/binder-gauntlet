import type { CardDef } from '@bg/engine'

// Neutrals — fill every tier; each shows off one keyword.
export const NEUTRAL: CardDef[] = [
  { id: 'nt-militia', name: 'Militia', tribe: 'neutral', tier: 1, attack: 3, health: 2 },
  { id: 'nt-squire', name: 'Squire', tribe: 'neutral', tier: 1, attack: 1, health: 2, keywords: ['ward'] },
  { id: 'nt-spearman', name: 'Spearman', tribe: 'neutral', tier: 2, attack: 3, health: 4, keywords: ['lunge'] },
  { id: 'nt-archer', name: 'Archer', tribe: 'neutral', tier: 2, attack: 3, health: 3, keywords: ['ranged'] },
  { id: 'nt-shield-knight', name: 'Shield Knight', tribe: 'neutral', tier: 3, attack: 4, health: 6, keywords: ['guard'] },
  { id: 'nt-duelist', name: 'Duelist', tribe: 'neutral', tier: 3, attack: 4, health: 4, keywords: ['twinStrike'] },
  { id: 'nt-assassin', name: 'Venom Assassin', tribe: 'neutral', tier: 4, attack: 3, health: 3, keywords: ['venom', 'lunge'] },
  { id: 'nt-ballista', name: 'Ballista', tribe: 'neutral', tier: 4, attack: 6, health: 4, keywords: ['ranged', 'pierce'] },
  { id: 'nt-warlord', name: 'Warlord', tribe: 'neutral', tier: 5, attack: 6, health: 9, keywords: ['cleave'] },
  {
    id: 'nt-storm-caller', name: 'Storm Caller', tribe: 'neutral', tier: 6, attack: 7, health: 9, keywords: ['ranged'],
    abilities: [{ trigger: 'onAttack', target: { kind: 'randomEnemy' }, effect: { kind: 'damage', amount: 2 } }],
  },
]
