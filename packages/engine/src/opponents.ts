// Opponent selection: a random ghost from the same turn near the run's target rating. docs/design.md §3.

import { parFor, type RatingModel } from './rating'
import type { Rng } from './rng'
import type { Ghost } from './run'

/** BR added per turn on top of the run's scale, so later fights lean harder. */
export const RAMP_PER_TURN = 8
export const PICK_WINDOW = 40

export function targetRating(model: RatingModel, turn: number, scale: number): number {
  return parFor(model, turn) + scale + RAMP_PER_TURN * (turn - 1)
}

/**
 * Picks a ghost for `turn` within ±window of the target, widening the window until something fits.
 * `excludeIds` avoids immediate repeats within a run.
 */
export function pickOpponent(
  pool: readonly Ghost[],
  model: RatingModel,
  turn: number,
  scale: number,
  rng: Rng,
  excludeIds: ReadonlySet<string> = new Set(),
): { ghost: Ghost; target: number } | null {
  const sameTurn = pool.filter((g) => g.turn === turn && g.board.some(Boolean))
  const fresh = sameTurn.filter((g) => !excludeIds.has(g.id))
  const candidates = fresh.length > 0 ? fresh : sameTurn
  if (candidates.length === 0) return null
  const target = targetRating(model, turn, scale)
  for (let window = PICK_WINDOW; window < 10000; window *= 2) {
    const near = candidates.filter((g) => Math.abs(g.rating - target) <= window)
    if (near.length > 0) return { ghost: rng.pick(near)!, target }
  }
  return null
}
