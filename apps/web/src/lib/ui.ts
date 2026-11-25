import type { Keyword } from '@bg/engine'

/** Short glyphs for keywords on compact cards (full names live in the detail panel). */
export const KEYWORD_GLYPH: Record<Keyword, string> = {
  guard: '🛡',
  ward: '◈',
  ranged: '➶',
  cleave: '⇹',
  pierce: '➹',
  venom: '☠',
  twinStrike: '⚔',
  rebirth: '↺',
  lunge: '↯',
  hunter: '◎',
  wild: '✱',
  infiltrate: '⤼',
  banish: '⊘',
}

export const tribeColor = (tribe: string) => `var(--t-${tribe})`

export interface UnitView {
  key: string
  cell: number
  cardId: string
  attack: number
  health: number
  keywords: Keyword[]
  gilded: boolean
  diamond?: boolean
}

export const signed = (n: number) => `${n >= 0 ? '+' : ''}${Math.round(n)}`
