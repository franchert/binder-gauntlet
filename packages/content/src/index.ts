import { buildContentIndex, type CardDef, type ContentIndex, type Tribe } from '@bg/engine'
import { ARCANIST } from './arcanist'
import { CORSAIR } from './corsair'
import { EMBERKIN } from './emberkin'
import { IRONCLAD } from './ironclad'
import { NEUTRAL } from './neutral'
import { RESTLESS } from './restless'
import { WILDKIN } from './wildkin'

/** Bump whenever card stats/abilities change: ghosts and anchors are re-rated per version. */
export const CONTENT_VERSION = '0.3.0'

/** Tribes in the shop pool for this content version. */
export const ACTIVE_TRIBES: Tribe[] = ['wildkin', 'ironclad', 'restless', 'emberkin', 'corsair', 'arcanist']

export const ALL_CARDS: CardDef[] = [...WILDKIN, ...IRONCLAD, ...RESTLESS, ...EMBERKIN, ...CORSAIR, ...ARCANIST, ...NEUTRAL]

export const CONTENT: ContentIndex = buildContentIndex(CONTENT_VERSION, ALL_CARDS)
