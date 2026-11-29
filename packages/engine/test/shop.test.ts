import { describe, expect, it } from 'vitest'
import {
  advance,
  botPolicies,
  buildContentIndex,
  buy,
  createRun,
  createShop,
  endTurn,
  fight,
  goldForTurn,
  lockIn,
  makeUnit,
  play,
  playBotRun,
  rankScale,
  reroll,
  RUN_LIVES,
  RUN_TURNS,
  sellFromBoard,
  startTurn,
  toggleFreeze,
  upgradeTier,
  UPGRADE_BASE,
  type CardDef,
  type Ghost,
  type ShopState,
} from '../src'

const cards: CardDef[] = [
  { id: 'a', name: 'A', tribe: 'wildkin', tier: 1, attack: 2, health: 2 },
  {
    id: 'buffer', name: 'Buffer', tribe: 'wildkin', tier: 1, attack: 1, health: 1,
    abilities: [{ trigger: 'onPlay', target: { kind: 'adjacent' }, effect: { kind: 'buff', attack: 1, health: 2 } }],
  },
  {
    id: 'grower', name: 'Grower', tribe: 'emberkin', tier: 1, attack: 1, health: 1,
    abilities: [{ trigger: 'endOfTurn', effect: { kind: 'buff', attack: 1, health: 0 } }],
  },
  {
    id: 'seller', name: 'Seller', tribe: 'corsair', tier: 1, attack: 1, health: 1,
    abilities: [{ trigger: 'onSell', effect: { kind: 'gainGold', amount: 2 } }],
  },
  { id: 'big', name: 'Big', tribe: 'ironclad', tier: 2, attack: 5, health: 5 },
  { id: 'big2', name: 'Big2', tribe: 'ironclad', tier: 2, attack: 4, health: 6 },
  { id: 'loser', name: 'Loser', tribe: 'neutral', tier: 1, attack: 0, health: 1 },
  {
    id: 'scavenger', name: 'Scavenger', tribe: 'restless', tier: 1, attack: 1, health: 1,
    abilities: [{ trigger: 'onAllyDeath', effect: { kind: 'buff', attack: 1, health: 0, permanent: true } }],
  },
  {
    id: 'lookout', name: 'Lookout', tribe: 'corsair', tier: 1, attack: 1, health: 2,
    abilities: [{ trigger: 'onReroll', limit: 2, effect: { kind: 'buff', attack: 1, health: 1 } }],
  },
]
const content = buildContentIndex('test', cards)

/** Fresh shop on turn 1 with controlled offers. */
function shopWith(offers: string[], gold = 10): ShopState {
  const s = createShop('t')
  startTurn(s, content)
  s.gold = gold
  s.offers = offers.map((cardId, i) => ({ id: `o${i}`, cardId }))
  return s
}

describe('shop economy', () => {
  it('gold ramps 3..10 and offers match tier', () => {
    expect([1, 2, 7, 8, 12].map(goldForTurn)).toEqual([3, 4, 9, 10, 10])
    const s = createShop('x')
    startTurn(s, content)
    expect(s.gold).toBe(3)
    expect(s.offers).toHaveLength(3)
    expect(s.upgradeCost).toBe(UPGRADE_BASE[2])
  })

  it('upgrade cost drops by 1 each turn and resets after upgrading', () => {
    const s = createShop('x')
    startTurn(s, content)
    startTurn(s, content)
    expect(s.upgradeCost).toBe(UPGRADE_BASE[2] - 1)
    s.gold = 10
    expect(upgradeTier(s).ok).toBe(true)
    expect(s.tier).toBe(2)
    expect(s.upgradeCost).toBe(UPGRADE_BASE[3])
  })

  it('buy costs 3, sell refunds 1, reroll costs 1', () => {
    const s = shopWith(['a', 'a', 'a'], 5)
    expect(buy(s, content, 0).ok).toBe(true)
    expect(s.gold).toBe(2)
    expect(buy(s, content, 0).ok).toBe(false)
    play(s, content, 0, 0)
    sellFromBoard(s, content, 0)
    expect(s.gold).toBe(3)
    reroll(s, content)
    expect(s.gold).toBe(2)
  })

  it('freeze keeps the offers into next turn', () => {
    const s = shopWith(['big', 'a', 'a'])
    toggleFreeze(s)
    startTurn(s, content)
    expect(s.offers.map((o) => o.cardId)).toEqual(['big', 'a', 'a'])
    expect(s.frozen).toBe(false)
  })
})

describe('shop triggers', () => {
  it('On Play buffs adjacent units', () => {
    const s = shopWith(['a', 'buffer'])
    buy(s, content, 0)
    play(s, content, 0, 0)
    buy(s, content, 0)
    play(s, content, 0, 1)
    expect(s.board[0]).toMatchObject({ attack: 3, health: 4 })
  })

  it('End of Turn triggers grow permanently', () => {
    const s = shopWith(['grower'])
    buy(s, content, 0)
    play(s, content, 0, 4)
    endTurn(s, content)
    startTurn(s, content)
    endTurn(s, content)
    expect(s.board[4]?.attack).toBe(3)
  })

  it('On Sell can grant gold', () => {
    const s = shopWith(['seller'], 3)
    buy(s, content, 0)
    play(s, content, 0, 0)
    sellFromBoard(s, content, 0)
    expect(s.gold).toBe(3) // 0 + 1 sell + 2 ability
  })

  it('On Reroll fires per reroll up to its per-turn limit, resetting next turn', () => {
    const s = shopWith(['lookout'], 10)
    buy(s, content, 0)
    play(s, content, 0, 0)
    for (let i = 0; i < 3; i += 1) reroll(s, content)
    expect(s.board[0]?.attack).toBe(3) // limit 2 per turn
    startTurn(s, content)
    s.gold = 5
    reroll(s, content)
    expect(s.board[0]?.attack).toBe(4)
  })
})

describe('triples', () => {
  it('three copies merge into a Gilded unit (double stats + buffs) and offer a discover', () => {
    const s = shopWith(['a', 'a', 'a'], 9)
    buy(s, content, 0)
    play(s, content, 0, 0)
    s.board[0]!.attack += 3 // a permanent buff carries over
    buy(s, content, 0)
    buy(s, content, 0)
    const gilded = s.board[0]!
    expect(gilded.gilded).toBe(true)
    expect(gilded.attack).toBe(2 * 2 + 3)
    expect(gilded.health).toBe(4)
    expect(s.bench.filter(Boolean)).toHaveLength(0)
    expect(s.discover).toHaveLength(1)
    expect(s.discover[0].every((id) => content.cards[id].tier === 2)).toBe(true)
    expect(s.discoverKind).toEqual(['gilded'])
  })

  it('three Gilded copies merge into a Diamond (4× stats + every buff) and offer a discover', () => {
    const s = shopWith(Array.from({ length: 9 }, () => 'a'), 27)
    buy(s, content, 0)
    play(s, content, 0, 4)
    s.board[4]!.health += 1 // buff on a plain copy
    buy(s, content, 0)
    buy(s, content, 0)
    expect(s.board[4]!.gilded).toBe(true)
    s.board[4]!.attack += 2 // buff on the Gilded copy
    for (let i = 0; i < 6; i += 1) buy(s, content, 0)
    const diamond = s.board[4]!
    expect(diamond.diamond).toBe(true)
    expect(diamond.gilded).toBe(true)
    expect(diamond.attack).toBe(2 * 4 + 2)
    expect(diamond.health).toBe(2 * 4 + 1)
    expect(s.bench.filter(Boolean)).toHaveLength(0)
    expect(s.discover).toHaveLength(4)
    expect(s.discoverKind).toEqual(['gilded', 'gilded', 'gilded', 'diamond'])
  })

  it('Diamond abilities are 3× strength', () => {
    const s = shopWith([], 0)
    s.board[1] = makeUnit(content.cards.a, 'plain')
    s.bench[0] = makeUnit(content.cards.buffer, 'dia', 2)
    expect(s.bench[0]).toMatchObject({ attack: 4, health: 4, gilded: true, diamond: true })
    play(s, content, 0, 0)
    expect(s.board[1]).toMatchObject({ attack: 2 + 3, health: 2 + 6 })
  })
})

describe('run loop', () => {
  const ghost = (board: Ghost['board']): Ghost => ({ id: 'g', turn: 1, board, rating: 1000, source: 'bot', contentVersion: 'test' })

  it('a ranked run keeps the given scale; an unranked run uses its rank scale', () => {
    const ranked = createRun(content, 'm', 37)
    expect(ranked.scale).toBe(37)
    expect(ranked.unranked).toBeUndefined()
    const unranked = createRun(content, 'm', 37, undefined, { unranked: 'Gold' })
    expect(unranked.scale).toBe(rankScale('Gold'))
    expect(unranked.unranked).toEqual({ rank: 'Gold' })
  })

  it('loses a life on loss and ends at 0 lives', () => {
    const run = createRun(content, 'r', 0)
    const strong = Array.from({ length: 9 }, (_, i) => (i < 3 ? { uid: `x${i}`, cardId: 'big', attack: 50, health: 50, keywords: [], gilded: false } : null))
    for (let i = 0; i < RUN_LIVES; i += 1) {
      lockIn(run, content)
      const { record } = fight(run, content, ghost(strong), 0)
      expect(record.outcome).toBe('loss')
      advance(run, content)
    }
    expect(run.lives).toBe(0)
    expect(run.phase).toBe('over')
    expect(run.battles).toHaveLength(RUN_LIVES)
  })

  it('permanent battle gains stay on the shop board after the fight', () => {
    const run = createRun(content, 'r3', 0)
    const u = (id: string, uid: string, attack: number, health: number) => ({ uid, cardId: id, attack, health, keywords: [], gilded: false })
    run.shop.board = Array.from({ length: 9 }, () => null)
    run.shop.board[0] = u('loser', 'l1', 0, 1)
    run.shop.board[3] = u('loser', 'l2', 0, 1)
    run.shop.board[6] = u('scavenger', 's1', 1, 1)
    const locked = lockIn(run, content)
    const opp = Array.from({ length: 9 }, (_, i) => (i === 0 ? u('big', 'b', 50, 50) : null))
    const { result } = fight(run, content, ghost(opp), 0)
    const gain = result.permanent[0].find((g) => g.uid === 's1')!
    expect(gain.attack).toBe(2) // both Losers died before the Scavenger
    const after = run.shop.board.find((x) => x?.uid === 's1')!
    expect([after.attack, after.health]).toEqual([3, 1])
    expect(locked.find((x) => x?.uid === 's1')!.attack).toBe(1) // the battle's own board is untouched
  })

  it(`ends after ${RUN_TURNS} turns`, () => {
    const run = createRun(content, 'r2', 0)
    const empty = Array.from({ length: 9 }, () => null)
    for (let i = 0; i < RUN_TURNS; i += 1) {
      expect(run.phase).toBe('shop')
      lockIn(run, content)
      fight(run, content, ghost(empty), 0)
      advance(run, content)
    }
    expect(run.phase).toBe('over')
  })
})

describe('bots', () => {
  it('bot runs are deterministic and field one board per turn', () => {
    const policy = botPolicies(['wildkin'])[2]
    const r1 = playBotRun(content, policy, 's')
    const r2 = playBotRun(content, policy, 's')
    expect(r1.boards).toHaveLength(RUN_TURNS)
    expect(JSON.stringify(r1)).toBe(JSON.stringify(r2))
    expect(r1.boards[RUN_TURNS - 1].filter(Boolean).length).toBeGreaterThan(3)
  })
})
