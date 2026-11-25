import type { CardDef } from '@bg/engine'

// Emberkin — shop-phase scaling: On Play, Ally Joins and End of Turn growth; burn at battle start.
export const EMBERKIN: CardDef[] = [
  {
    id: 'em-ember-mote', name: 'Ember Mote', tribe: 'emberkin', tier: 1, attack: 0, health: 3,
    abilities: [{ trigger: 'endOfTurn', effect: { kind: 'buff', attack: 1, health: 0 } }],
  },
  {
    id: 'em-cinder-imp', name: 'Cinder Imp', tribe: 'emberkin', tier: 1, attack: 2, health: 2,
    abilities: [{ trigger: 'onPlay', target: { kind: 'randomAlly' }, effect: { kind: 'buff', attack: 1, health: 1 } }],
  },
  {
    id: 'em-flame-dancer', name: 'Flame Dancer', tribe: 'emberkin', tier: 2, attack: 1, health: 3,
    abilities: [{ trigger: 'onAllySummoned', ifTribe: 'emberkin', effect: { kind: 'buff', attack: 1, health: 1 } }],
  },
  {
    id: 'em-heat-sink', name: 'Heat Sink', tribe: 'emberkin', tier: 2, attack: 1, health: 3,
    abilities: [{ trigger: 'endOfTurn', target: { kind: 'adjacent', tribe: 'emberkin' }, effect: { kind: 'buff', attack: 1, health: 1 } }],
  },
  {
    id: 'em-lava-golem', name: 'Lava Golem', tribe: 'emberkin', tier: 3, attack: 2, health: 4,
    abilities: [{ trigger: 'onAllySummoned', ifTribe: 'emberkin', effect: { kind: 'buff', attack: 1, health: 1 } }],
  },
  {
    id: 'em-firebrand', name: 'Firebrand', tribe: 'emberkin', tier: 3, attack: 2, health: 6,
    abilities: [{ trigger: 'onPlay', target: { kind: 'allAllies', tribe: 'emberkin' }, effect: { kind: 'buff', attack: 1, health: 1 } }],
  },
  {
    id: 'em-inferno-djinn', name: 'Inferno Djinn', tribe: 'emberkin', tier: 4, attack: 3, health: 4,
    abilities: [{ trigger: 'endOfTurn', target: { kind: 'randomAlly', tribe: 'emberkin' }, effect: { kind: 'buff', attack: 1, health: 1 } }],
  },
  {
    id: 'em-blaze-wyrm', name: 'Blaze Wyrm', tribe: 'emberkin', tier: 4, attack: 6, health: 8,
    abilities: [{ trigger: 'startOfBattle', target: { kind: 'randomEnemy', count: 2 }, effect: { kind: 'damage', amount: 2 } }],
  },
  // counter (Emberkin ▶ Wildkin): scorches every unit the enemy summons mid-battle (only Wildkin does)
  {
    id: 'em-ashbringer', name: 'Ashbringer', tribe: 'emberkin', tier: 4, attack: 5, health: 7,
    abilities: [{ trigger: 'onEnemySummoned', target: { kind: 'summoned' }, effect: { kind: 'damage', amount: 3 } }],
  },
  {
    id: 'em-sunfire', name: 'Sunfire Elemental', tribe: 'emberkin', tier: 5, attack: 4, health: 6,
    abilities: [{ trigger: 'endOfTurn', effect: { kind: 'buff', attack: 1, health: 1 } }],
  },
  {
    id: 'em-ember-lord', name: 'Ember Lord', tribe: 'emberkin', tier: 5, attack: 4, health: 4,
    abilities: [{ trigger: 'onAllySummoned', ifTribe: 'emberkin', target: { kind: 'allAllies', tribe: 'emberkin' }, effect: { kind: 'buff', attack: 1, health: 1 } }],
  },
  {
    id: 'em-living-volcano', name: 'Living Volcano', tribe: 'emberkin', tier: 6, attack: 6, health: 6,
    abilities: [{ trigger: 'startOfBattle', target: { kind: 'allEnemies' }, effect: { kind: 'damage', amount: 2 } }],
  },
  {
    id: 'em-heart-of-flame', name: 'Heart of Flame', tribe: 'emberkin', tier: 6, attack: 6, health: 8,
    abilities: [{ trigger: 'endOfTurn', target: { kind: 'adjacent', tribe: 'emberkin' }, effect: { kind: 'buff', attack: 1, health: 1 } }],
  },
]
