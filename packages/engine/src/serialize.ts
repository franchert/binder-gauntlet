// Compact board encoding for the bundled ghost pool / anchors (keeps the JSON small).
// A unit is [cardId, attack, health, keywords (comma list), rank 0|1|2 (plain/Gilded/Diamond)]; empty cells are 0.

import { rankOf, type Board, type Keyword, type UnitInstance } from './types'
import type { Anchor, RatingModel } from './rating'
import type { Ghost } from './run'

export type EncodedUnit = [string, number, number, string, 0 | 1 | 2]
export type EncodedBoard = (EncodedUnit | 0)[]

export function encodeBoard(board: Board): EncodedBoard {
  return board.map((u) => (u ? [u.cardId, u.attack, u.health, u.keywords.join(','), rankOf(u)] : 0))
}

export function decodeBoard(enc: EncodedBoard, uidPrefix: string): Board {
  return enc.map((e, cell): UnitInstance | null =>
    e === 0
      ? null
      : {
          uid: `${uidPrefix}${cell}`,
          cardId: e[0],
          attack: e[1],
          health: e[2],
          keywords: e[3] ? (e[3].split(',') as Keyword[]) : [],
          gilded: e[4] >= 1,
          ...(e[4] === 2 ? { diamond: true } : {}),
        },
  )
}

export interface EncodedRated {
  id: string
  turn: number
  rating: number
  board: EncodedBoard
}

export interface GhostBundle {
  contentVersion: string
  generatedAt: string
  par: number[]
  anchors: EncodedRated[]
  ghosts: EncodedRated[]
}

export function decodeBundle(bundle: GhostBundle): { model: RatingModel; ghosts: Ghost[] } {
  const anchors: Anchor[] = bundle.anchors.map((a) => ({ id: a.id, turn: a.turn, rating: a.rating, board: decodeBoard(a.board, `${a.id}:`) }))
  const ghosts: Ghost[] = bundle.ghosts.map((g) => ({
    id: g.id,
    turn: g.turn,
    rating: g.rating,
    board: decodeBoard(g.board, `${g.id}:`),
    source: 'bot',
    contentVersion: bundle.contentVersion,
  }))
  return { model: { contentVersion: bundle.contentVersion, anchors, par: bundle.par }, ghosts }
}
