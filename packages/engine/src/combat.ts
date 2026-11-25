// Auto-battle resolution. Pure + deterministic for a given rng. See docs/design.md §1.
//
// Rules summary:
//  - Lanes collapse forward before the battle and after every death wave.
//  - Sides alternate activations; within a side units act in reading order (front L→R, mid, back),
//    via a wrapping pointer. Only the front unit of a lane may attack, unless it has Ranged.
//  - The side with more units goes first (seeded coin flip on ties).
//  - Targeting: Guard (front row) forces → Lunge / Hunter / Wild → frontmost enemy in own lane,
//    else nearest lane (seeded tie-break).
//  - Melee exchanges damage simultaneously; Ranged takes no retaliation.

import { adjacentCells, CELLS, cellAt, findFreeCell, laneDistanceGroups, laneOf, LANES, rowOf, ROWS } from './grid'
import type { Rng } from './rng'
import type {
  Ability,
  BattleTrigger,
  Board,
  CardDef,
  ContentIndex,
  Keyword,
  Rank,
  Selector,
} from './types'
import { ABILITY_MULT, getCard, rankOf } from './types'

export type Side = 0 | 1
export const MAX_ACTIVATIONS = 120
const MAX_RESOLVE_WAVES = 60

export interface UnitSnapshot {
  id: string
  side: Side
  cardId: string
  attack: number
  health: number
  keywords: Keyword[]
  gilded: boolean
  diamond?: boolean
  cell: number
}

export type BattleEvent =
  | { t: 'begin'; first: Side; units: UnitSnapshot[] }
  | { t: 'move'; id: string; to: number }
  | { t: 'attack'; id: string; target: string }
  | { t: 'trigger'; id: string; trigger: BattleTrigger }
  | { t: 'damage'; id: string; amount: number; health: number; source?: string }
  | { t: 'ward'; id: string }
  | { t: 'death'; id: string }
  | { t: 'rebirth'; id: string; cell: number; attack: number; health: number }
  | { t: 'summon'; unit: UnitSnapshot }
  | { t: 'buff'; id: string; attack: number; health: number; permanent?: boolean }
  | { t: 'keyword'; id: string; keyword: Keyword }
  | { t: 'unkeyword'; id: string; keyword: Keyword }
  | { t: 'end'; winner: Side | 'draw' }

export interface BattleResult {
  winner: Side | 'draw'
  /** sum of shop tiers of the winner's surviving units (Gilded +1, Diamond +2 each); 0 on draw */
  margin: number
  survivors: [UnitSnapshot[], UnitSnapshot[]]
  activations: number
  events: BattleEvent[]
  /** per side: permanent gains (by board unit uid) to apply to the units after the battle */
  permanent: [PermanentGain[], PermanentGain[]]
}

/** Stats a board unit keeps after the battle (from `permanent` buffs). */
export interface PermanentGain {
  uid: string
  attack: number
  health: number
}

export interface BattleOptions {
  /** record the event log (turn off for bulk simulation) */
  record?: boolean
}

interface BUnit {
  id: string
  /** the board unit's uid; null for units summoned mid-battle (nothing to keep permanent gains) */
  uid: string | null
  side: Side
  card: CardDef
  attack: number
  health: number
  keywords: Set<Keyword>
  /** 0 plain, 1 Gilded, 2 Diamond */
  rank: Rank
  /** attack when the unit entered the battle (Rebirth returns with it) */
  startAttack: number
  cell: number
  alive: boolean
  rebirthUsed: boolean
  fires: number[]
  killer: BUnit | null
  /** last enemy that damaged this unit without killing it (the `attacker` selector) */
  hurtBy: BUnit | null
  /** the enemy whose summon is firing this unit's Enemy Summoned ability */
  summonedFoe: BUnit | null
}

const living = (u: BUnit | null | undefined): u is BUnit => !!u && u.alive && u.health > 0

class Battle {
  grid: [(BUnit | null)[], (BUnit | null)[]] = [Array(CELLS).fill(null), Array(CELLS).fill(null)]
  events: BattleEvent[] = []
  hurt: BUnit[] = []
  lastActed: [number, number] = [-1, -1]
  summonCount: [number, number] = [0, 0]
  kept: [Map<string, PermanentGain>, Map<string, PermanentGain>] = [new Map(), new Map()]
  first: Side = 0

  constructor(
    private content: ContentIndex,
    private rng: Rng,
    private record: boolean,
  ) {}

  emit(e: BattleEvent) {
    if (this.record) this.events.push(e)
  }

  snapshot(u: BUnit): UnitSnapshot {
    return {
      id: u.id,
      side: u.side,
      cardId: u.card.id,
      attack: u.attack,
      health: u.health,
      keywords: [...u.keywords],
      gilded: u.rank >= 1,
      ...(u.rank === 2 ? { diamond: true } : {}),
      cell: u.cell,
    }
  }

  makeUnit(side: Side, id: string, card: CardDef, attack: number, health: number, keywords: Keyword[], rank: Rank, cell: number, uid: string | null = null): BUnit {
    const u: BUnit = {
      id,
      uid,
      side,
      card,
      attack,
      health,
      keywords: new Set(keywords),
      rank,
      startAttack: attack,
      cell,
      alive: true,
      rebirthUsed: false,
      fires: (card.abilities ?? []).map(() => 0),
      killer: null,
      hurtBy: null,
      summonedFoe: null,
    }
    this.grid[side][cell] = u
    return u
  }

  load(side: Side, board: Board) {
    const prefix = side === 0 ? 'A' : 'B'
    board.forEach((inst, cell) => {
      if (!inst) return
      const card = getCard(this.content, inst.cardId)
      this.makeUnit(side, `${prefix}${cell}`, card, inst.attack, inst.health, inst.keywords, rankOf(inst), cell, inst.uid)
    })
  }

  units(side: Side): BUnit[] {
    return this.grid[side].filter(living)
  }

  /** Living units in cell (reading) order. */
  ordered(side: Side): BUnit[] {
    return this.units(side).sort((a, b) => a.cell - b.cell)
  }

  collapse(side: Side) {
    const g = this.grid[side]
    for (let lane = 0; lane < LANES; lane += 1) {
      const stack: BUnit[] = []
      for (let row = 0; row < ROWS; row += 1) {
        const u = g[cellAt(row, lane)]
        if (living(u)) stack.push(u)
        g[cellAt(row, lane)] = null
      }
      stack.forEach((u, row) => {
        const to = cellAt(row, lane)
        g[to] = u
        if (u.cell !== to) {
          u.cell = to
          this.emit({ t: 'move', id: u.id, to })
        }
      })
    }
  }

  // ---------- targeting ----------

  isLaneFront(u: BUnit): boolean {
    const g = this.grid[u.side]
    for (let row = 0; row < rowOf(u.cell); row += 1) {
      if (living(g[cellAt(row, laneOf(u.cell))])) return false
    }
    return true
  }

  canAttack(u: BUnit): boolean {
    return living(u) && u.attack > 0 && (u.keywords.has('ranged') || this.isLaneFront(u))
  }

  laneUnits(side: Side, lane: number): BUnit[] {
    const out: BUnit[] = []
    for (let row = 0; row < ROWS; row += 1) {
      const u = this.grid[side][cellAt(row, lane)]
      if (living(u)) out.push(u)
    }
    return out
  }

  /** Nearest non-empty enemy lane from `lane` (random tie-break), or null. */
  nearestLane(side: Side, lane: number, filter?: (u: BUnit) => boolean): BUnit[] | null {
    for (const group of laneDistanceGroups(lane)) {
      const candidates = group
        .map((l) => this.laneUnits(side, l).filter((u) => (filter ? filter(u) : true)))
        .filter((arr) => arr.length > 0)
      if (candidates.length === 1) return candidates[0]
      if (candidates.length > 1) return this.rng.pick(candidates)!
    }
    return null
  }

  chooseTarget(attacker: BUnit): BUnit | null {
    const foe: Side = attacker.side === 0 ? 1 : 0
    const enemies = this.units(foe)
    if (enemies.length === 0) return null
    const lane = laneOf(attacker.cell)

    const isGuard = (u: BUnit) => u.keywords.has('guard') && rowOf(u.cell) === 0
    if (!attacker.keywords.has('infiltrate') && enemies.some(isGuard)) {
      const laneGuards = this.nearestLane(foe, lane, isGuard)
      if (laneGuards) return laneGuards[0]
    }
    if (attacker.keywords.has('lunge')) {
      const l = this.nearestLane(foe, lane)
      return l ? l[l.length - 1] : null
    }
    if (attacker.keywords.has('hunter')) {
      const min = Math.min(...enemies.map((u) => u.health))
      return this.rng.pick(enemies.filter((u) => u.health === min).sort((a, b) => a.cell - b.cell))!
    }
    if (attacker.keywords.has('wild')) {
      return this.rng.pick(enemies.sort((a, b) => a.cell - b.cell))!
    }
    const l = this.nearestLane(foe, lane)
    return l ? l[0] : null
  }

  // ---------- damage ----------

  dealDamage(source: BUnit | null, target: BUnit, amount: number, fromAttack: boolean, pierce: boolean): void {
    if (amount <= 0 || !living(target)) return
    if (target.keywords.has('ward')) {
      target.keywords.delete('ward')
      this.emit({ t: 'ward', id: target.id })
      return
    }
    const before = target.health
    target.health -= amount
    if (fromAttack && source?.keywords.has('venom') && target.health > 0) target.health = 0
    this.emit({ t: 'damage', id: target.id, amount, health: target.health, source: source?.id })
    if (target.health <= 0) {
      target.killer = source
      const excess = amount - before
      if (pierce && excess > 0) {
        const behindRow = rowOf(target.cell) + 1
        if (behindRow < ROWS) {
          const behind = this.grid[target.side][cellAt(behindRow, laneOf(target.cell))]
          if (living(behind)) this.dealDamage(source, behind, excess, fromAttack, pierce)
        }
      }
    } else {
      if (source && source.side !== target.side) target.hurtBy = source
      this.hurt.push(target)
    }
  }

  // ---------- abilities ----------

  fire(unit: BUnit, trigger: BattleTrigger, ally?: BUnit) {
    const abilities = unit.card.abilities ?? []
    abilities.forEach((ab, idx) => {
      if (ab.trigger !== trigger) return
      if (ab.limit !== undefined && unit.fires[idx] >= ab.limit) return
      if (ab.ifTribe && ally && ally.card.tribe !== ab.ifTribe) return
      unit.fires[idx] += 1
      this.emit({ t: 'trigger', id: unit.id, trigger })
      this.apply(unit, ab)
    })
  }

  /** `enemyFilter` narrows the enemy pool for enemy selectors (e.g. only units that have a keyword). */
  select(source: BUnit, sel: Selector | undefined, fallback: Selector['kind'], enemyFilter?: (u: BUnit) => boolean): BUnit[] {
    const kind = sel?.kind ?? fallback
    const side = source.side
    const foe: Side = side === 0 ? 1 : 0
    const tribeOk = (u: BUnit) => !sel?.tribe || u.card.tribe === sel.tribe
    const allies = this.ordered(side).filter((u) => u !== source && tribeOk(u))
    const count = sel?.count ?? 1
    const enemies = () => this.ordered(foe).filter((u) => !enemyFilter || enemyFilter(u))
    switch (kind) {
      case 'self':
        return living(source) ? [source] : []
      case 'adjacent':
        return adjacentCells(source.cell)
          .map((c) => this.grid[side][c])
          .filter((u): u is BUnit => living(u) && u !== source && tribeOk(u))
      case 'lane':
        return allies.filter((u) => laneOf(u.cell) === laneOf(source.cell))
      case 'row':
        return allies.filter((u) => rowOf(u.cell) === rowOf(source.cell))
      case 'randomAlly':
        return this.rng.shuffle(allies).slice(0, count)
      case 'allAllies':
        return allies
      case 'randomEnemy':
        return this.rng.shuffle(enemies()).slice(0, count)
      case 'allEnemies':
        return enemies()
      case 'frontEnemy': {
        const l = this.nearestLane(foe, laneOf(source.cell))
        return l ? [l[0]] : []
      }
      case 'attacker':
        return living(source.hurtBy) && source.hurtBy.side === foe ? [source.hurtBy] : []
      case 'summoned':
        return living(source.summonedFoe) && source.summonedFoe.side === foe ? [source.summonedFoe] : []
    }
  }

  findSummonCell(side: Side, origin: number): number | null {
    const g = this.grid[side]
    return findFreeCell((c) => !g[c], origin)
  }

  apply(source: BUnit, ab: Ability) {
    const mult = ABILITY_MULT[source.rank]
    const eff = ab.effect
    switch (eff.kind) {
      case 'buff':
        for (const u of this.select(source, ab.target, 'self')) {
          u.attack += eff.attack * mult
          u.health += eff.health * mult
          const keep = eff.permanent && u.uid !== null
          if (keep) {
            const g = this.kept[u.side].get(u.uid!) ?? { uid: u.uid!, attack: 0, health: 0 }
            g.attack += eff.attack * mult
            g.health += eff.health * mult
            this.kept[u.side].set(u.uid!, g)
          }
          this.emit({ t: 'buff', id: u.id, attack: u.attack, health: u.health, ...(keep ? { permanent: true } : {}) })
        }
        return
      case 'damage':
        for (const u of this.select(source, ab.target, 'randomEnemy')) {
          this.dealDamage(source, u, eff.amount * mult, false, false)
        }
        return
      case 'grantKeyword':
        for (const u of this.select(source, ab.target, 'self')) {
          if (!u.keywords.has(eff.keyword)) {
            u.keywords.add(eff.keyword)
            this.emit({ t: 'keyword', id: u.id, keyword: eff.keyword })
          }
        }
        return
      case 'removeKeyword': {
        const kw = eff.keyword
        for (const u of this.select(source, ab.target, 'randomEnemy', (x) => x.keywords.has(kw))) {
          if (u.keywords.delete(kw)) this.emit({ t: 'unkeyword', id: u.id, keyword: kw })
        }
        return
      }
      case 'summon': {
        const card = getCard(this.content, eff.cardId)
        for (let i = 0; i < eff.count * mult; i += 1) {
          const cell = this.findSummonCell(source.side, source.cell)
          if (cell === null) return
          this.summonCount[source.side] += 1
          const id = `${source.side === 0 ? 'A' : 'B'}s${this.summonCount[source.side]}`
          const u = this.makeUnit(source.side, id, card, card.attack, card.health, card.keywords ?? [], 0, cell)
          this.emit({ t: 'summon', unit: this.snapshot(u) })
          for (const w of this.ordered(source.side === 0 ? 1 : 0)) {
            w.summonedFoe = u
            this.fire(w, 'onEnemySummoned')
            w.summonedFoe = null
          }
        }
        return
      }
      case 'gainGold':
      case 'addCard':
        return // shop-only effects
    }
  }

  /** Fires onHurt for survivors and processes deaths until the board is stable. */
  resolve() {
    for (let wave = 0; wave < MAX_RESOLVE_WAVES; wave += 1) {
      const hurt = [...new Set(this.hurt)].filter(living)
      this.hurt = []
      for (const u of hurt) this.fire(u, 'onHurt')

      const sideOrder: Side[] = [this.first, this.first === 0 ? 1 : 0]
      const dead: BUnit[] = []
      for (const side of sideOrder) {
        for (const u of this.grid[side]) if (u && u.alive && u.health <= 0) dead.push(u)
      }
      if (dead.length === 0 && this.hurt.length === 0) return
      dead.sort((a, b) => sideOrder.indexOf(a.side) - sideOrder.indexOf(b.side) || a.cell - b.cell)

      for (const u of dead) {
        u.alive = false
        this.grid[u.side][u.cell] = null
        this.emit({ t: 'death', id: u.id })
      }
      for (const u of dead) {
        // Banish: killed by an enemy with Banish → no On Death, no Rebirth
        const banished = !!u.killer && u.killer.side !== u.side && u.killer.keywords.has('banish')
        if (!banished) this.fire(u, 'onDeath')
        for (const ally of this.ordered(u.side)) this.fire(ally, 'onAllyDeath', u)
        if (u.killer && living(u.killer) && u.killer.side !== u.side) this.fire(u.killer, 'onKill')
        if (!banished && u.keywords.has('rebirth') && !u.rebirthUsed) {
          const cell = this.findSummonCell(u.side, u.cell)
          if (cell !== null) {
            u.alive = true
            u.rebirthUsed = true
            u.health = 1
            u.attack = u.startAttack
            u.keywords = new Set((u.card.keywords ?? []).filter((k) => k !== 'rebirth'))
            u.cell = cell
            u.killer = null
            u.hurtBy = null
            this.grid[u.side][cell] = u
            this.emit({ t: 'rebirth', id: u.id, cell, attack: u.attack, health: u.health })
          }
        }
      }
      this.collapse(0)
      this.collapse(1)
    }
  }

  // ---------- main loop ----------

  nextAttacker(side: Side): BUnit | null {
    const ready = this.ordered(side).filter((u) => this.canAttack(u))
    if (ready.length === 0) return null
    const next = ready.find((u) => u.cell > this.lastActed[side]) ?? ready[0]
    this.lastActed[side] = next.cell
    return next
  }

  attack(attacker: BUnit) {
    const strikes = attacker.keywords.has('twinStrike') ? 2 : 1
    for (let s = 0; s < strikes; s += 1) {
      if (!living(attacker)) return
      let target = this.chooseTarget(attacker)
      if (!target) return
      this.emit({ t: 'attack', id: attacker.id, target: target.id })
      this.fire(attacker, 'onAttack')
      this.resolve()
      if (!living(attacker)) return
      if (!living(target)) {
        target = this.chooseTarget(attacker)
        if (!target) return
      }
      const atk = attacker.attack
      const retaliation = attacker.keywords.has('ranged') ? 0 : target.attack
      const pierce = attacker.keywords.has('pierce')
      const hits = [target]
      if (attacker.keywords.has('cleave')) {
        const row = rowOf(target.cell)
        for (const l of [laneOf(target.cell) - 1, laneOf(target.cell) + 1]) {
          if (l < 0 || l >= LANES) continue
          const u = this.grid[target.side][cellAt(row, l)]
          if (living(u)) hits.push(u)
        }
      }
      for (const h of hits) this.dealDamage(attacker, h, atk, true, pierce)
      if (retaliation > 0) this.dealDamage(target, attacker, retaliation, true, false)
      this.resolve()
    }
  }

  run(a: Board, b: Board): BattleResult {
    this.load(0, a)
    this.load(1, b)
    this.collapse(0)
    this.collapse(1)
    const ca = this.units(0).length
    const cb = this.units(1).length
    this.first = ca > cb ? 0 : cb > ca ? 1 : this.rng.chance(0.5) ? 0 : 1
    this.events = [] // initial collapse moves are folded into the begin snapshot
    this.emit({ t: 'begin', first: this.first, units: [...this.ordered(0), ...this.ordered(1)].map((u) => this.snapshot(u)) })

    const second: Side = this.first === 0 ? 1 : 0
    for (const side of [this.first, second]) {
      for (const u of this.ordered(side)) this.fire(u, 'startOfBattle')
    }
    this.resolve()

    let side: Side = this.first
    let activations = 0
    let idle = 0
    while (this.units(0).length > 0 && this.units(1).length > 0 && activations < MAX_ACTIVATIONS) {
      const attacker = this.nextAttacker(side)
      if (attacker) {
        this.attack(attacker)
        activations += 1
        idle = 0
      } else if ((idle += 1) >= 2) {
        break // neither side can attack
      }
      side = side === 0 ? 1 : 0
    }

    const aliveA = this.ordered(0)
    const aliveB = this.ordered(1)
    const winner: Side | 'draw' =
      aliveA.length > 0 && aliveB.length === 0 ? 0 : aliveB.length > 0 && aliveA.length === 0 ? 1 : 'draw'
    const winners = winner === 0 ? aliveA : winner === 1 ? aliveB : []
    const margin = winners.reduce((sum, u) => sum + u.card.tier + u.rank, 0)
    this.emit({ t: 'end', winner })
    return {
      winner,
      margin,
      survivors: [aliveA.map((u) => this.snapshot(u)), aliveB.map((u) => this.snapshot(u))],
      activations,
      events: this.events,
      permanent: [[...this.kept[0].values()], [...this.kept[1].values()]],
    }
  }
}

/** Resolve a battle between board A (side 0, usually the player) and board B (side 1). */
export function simulateBattle(a: Board, b: Board, content: ContentIndex, rng: Rng, options: BattleOptions = {}): BattleResult {
  return new Battle(content, rng, options.record ?? true).run(a, b)
}
