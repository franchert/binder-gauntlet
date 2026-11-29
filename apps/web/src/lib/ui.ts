import type { Keyword } from '@bg/engine'

/** Short glyphs for keywords on compact cards (full names live in the detail panel). */
export const KEYWORD_GLYPH: Record<Keyword, string> = {
  guard: '🛡',
  ward: '◈',
  ranged: '➶',
  cleave: '⇹',
  pierce: '🎯',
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

/** unit portrait (public/art/units/<card id>.png, 128×128 pixel art); relative so it works under any base path */
export const unitArt = (cardId: string) => `${import.meta.env.BASE_URL}art/units/${cardId}.png`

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
