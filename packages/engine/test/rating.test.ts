import { describe, expect, it } from 'vitest'
import {
  battleScore,
  createRng,
  decisiveMargin,
  decodeBoard,
  displayRating,
  encodeBoard,
  fitRatings,
  pickOpponent,
  rankFor,
  rankScale,
  RANKS,
  ratingDelta,
  solveRating,
  winProb,
  type Board,
  type Ghost,
  type PairResult,
  type RatingModel,
} from '../src'

describe('Elo helpers', () => {
  it('a 200-point edge wins ~76%', () => {
    expect(winProb(1200, 1000)).toBeCloseTo(0.76, 2)
    expect(winProb(1000, 1000)).toBe(0.5)
  })

  it('fitRatings recovers known spacings from expected scores', () => {
    const truth = [0, 100, 250, 400, 600]
    const results: PairResult[] = []
    for (let i = 0; i < truth.length; i += 1) {
      for (let j = i + 1; j < truth.length; j += 1) {
        const n = 2000
        results.push({ i, j, n, score: n * winProb(truth[i], truth[j]) })
      }
    }
    const fitted = fitRatings(truth.length, results, [0])
    expect(fitted[0]).toBeCloseTo(1000, 0)
    truth.forEach((t, k) => expect(Math.abs(fitted[k] - fitted[0] - t)).toBeLessThan(10))
  })

  it('solveRating finds the rating implied by results', () => {
    const r = solveRating([
      { rating: 1000, score: 76, n: 100 },
      { rating: 1000, score: 76, n: 100 },
    ])
    expect(Math.abs(r - 1200)).toBeLessThan(10)
  })

  it('solveRating is not clamped for very strong boards', () => {
    const r = solveRating([{ rating: 9000, score: 20, n: 20 }])
    expect(r).toBeGreaterThan(9000)
  })
})

describe('player rating', () => {
  it('scores wins 0.75–1 and losses 0–0.25 by margin', () => {
    expect(battleScore('draw', 0, 5)).toBe(0.5)
    expect(battleScore('win', 0, 5)).toBe(0.75)
    expect(battleScore('win', 999, 5)).toBe(1)
    expect(battleScore('loss', -999, 5)).toBe(0)
    expect(battleScore('loss', -1, 12)).toBeGreaterThan(0.2)
  })

  it('caps the decisive margin once shop tiers plateau', () => {
    expect(decisiveMargin(4)).toBe(8)
    expect(decisiveMargin(12)).toBe(20)
    expect(decisiveMargin(20)).toBe(20)
    expect(battleScore('win', 20, 20)).toBe(1)
  })

  it('beating an equal opponent raises rating; losing lowers it', () => {
    expect(ratingDelta(0, 0, battleScore('win', 5, 6))).toBeGreaterThan(0)
    expect(ratingDelta(0, 0, battleScore('loss', -5, 6))).toBeLessThan(0)
    // a narrow win over a much stronger opponent is worth more than over a weaker one
    expect(ratingDelta(0, 300, 0.8)).toBeGreaterThan(ratingDelta(0, -300, 0.8))
  })

  it('maps ratings to ranks', () => {
    expect(displayRating(0)).toBe(1500)
    expect(rankFor(0).name).toBe('Silver')
    expect(rankFor(600).name).toBe('Mythic')
    expect(rankFor(-200).name).toBe('Bronze')
  })
})

describe('opponents', () => {
  const unit = { uid: 'x', cardId: 'c', attack: 1, health: 1, keywords: [], gilded: false }
  const board = [unit, null, null, null, null, null, null, null, null]
  const g = (id: string, turn: number, rating: number): Ghost => ({ id, turn, rating, board, source: 'bot', contentVersion: 'v' })
  const model: RatingModel = { contentVersion: 'v', anchors: [], par: [1000, 1100, 1200] }

  it('picks a same-turn ghost near the target, widening when needed', () => {
    const pool = [g('a', 2, 1100), g('b', 2, 1700), g('c', 3, 1100)]
    const pick = pickOpponent(pool, model, 2, 0, createRng(1))
    expect(pick?.ghost.id).toBe('a')
    const far = pickOpponent(pool, model, 2, 600, createRng(1))
    expect(far?.ghost.id).toBe('b')
  })

  it('avoids repeats when possible', () => {
    const pool = [g('a', 1, 1000), g('b', 1, 1010)]
    const pick = pickOpponent(pool, model, 1, 0, createRng(1), new Set(['a']))
    expect(pick?.ghost.id).toBe('b')
  })
})

describe('serialization', () => {
  it('round-trips boards', () => {
    const b: Board = [
      { uid: 'u1', cardId: 'x', attack: 3, health: 4, keywords: ['ward' as const, 'guard' as const], gilded: true },
      null, null, null, null, null, null, null,
      { uid: 'u2', cardId: 'y', attack: 1, health: 1, keywords: [], gilded: false },
    ]
    b[4] = { uid: 'u3', cardId: 'z', attack: 8, health: 8, keywords: [], gilded: true, diamond: true }
    const back = decodeBoard(encodeBoard(b), 'g:')
    expect(back[0]).toMatchObject({ cardId: 'x', attack: 3, health: 4, keywords: ['ward', 'guard'], gilded: true })
    expect(back[0]?.diamond).toBeUndefined()
    expect(back[4]).toMatchObject({ cardId: 'z', gilded: true, diamond: true })
    expect(back[8]).toMatchObject({ cardId: 'y', keywords: [], gilded: false })
    expect(back[1]).toBeNull()
  })
})

describe('rankScale (unranked difficulty)', () => {
  it('lands inside its own rank band and rises with rank', () => {
    let prev = -Infinity
    for (const r of RANKS) {
      const scale = rankScale(r.name)
      expect(rankFor(scale).name).toBe(r.name)
      expect(scale).toBeGreaterThan(prev)
      prev = scale
    }
  })

  it('is the band middle for bounded ranks', () => {
    expect(displayRating(rankScale('Gold'))).toBe(1625)
    expect(displayRating(rankScale('Bronze'))).toBe(1325)
    expect(displayRating(rankScale('Mythic'))).toBe(2075)
  })
})
