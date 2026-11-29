// Game store: profile (rating + history), the active run, and the current battle.
// The engine mutates plain state objects in place; we persist after every action.

import { defineStore } from 'pinia'
import { markRaw, toRaw } from 'vue'
import { CONTENT, CONTENT_VERSION } from '@bg/content'
import {
  advance,
  autoArrange,
  battleScore,
  boardOffset,
  buy,
  chooseDiscover,
  cloneBoard,
  createRng,
  createRun,
  fight,
  lockIn,
  moveOnBoard,
  parFor,
  pickOpponent,
  play,
  ratingDelta,
  reroll,
  runSummary,
  RUN_SCHEMA,
  sellFromBench,
  sellFromBoard,
  toggleFreeze,
  upgradeTier,
  type ActionResult,
  type BattleRecord,
  type BattleResult,
  type Board,
  type Ghost,
  type RankName,
  type RatingModel,
  type RunState,
  type ShopState,
} from '@bg/engine'
import { loadGameData } from '@/lib/data'
import { rateBoardAsync } from '@/lib/ratingClient'
import { loadJson, loadLocal, removeLocal, saveJson, saveLocal } from '@/lib/storage'

export const PROFILE_SCHEMA = 1
const PLAYER_GHOSTS_PER_TURN = 40

export interface TurnLog {
  turn: number
  outcome: BattleRecord['outcome']
  margin: number
  opponentOffset: number
  boardOffset: number | null
  ratingDelta: number
}

export interface RunHistoryEntry {
  seed: string
  startedAt: string
  endedAt: string
  contentVersion: string
  scale: number
  /** set for an unranked run: played at this rank's fixed scale, rating untouched */
  unranked?: { rank: RankName }
  wins: number
  losses: number
  draws: number
  ratingDelta: number
  ratingAfter: number
  /** mean board offset vs par across rated turns (how strong your boards were for their turn) */
  performance: number | null
  /** mean opponent offset: the scale you were tested at */
  opposition: number
  turns: TurnLog[]
}

export interface Profile {
  schema: number
  pr: number
  bestPr: number
  runs: RunHistoryEntry[]
}

export interface ActiveBattle {
  result: BattleResult
  record: BattleRecord
  opponent: Ghost
  myBoard: Board
  par: number
}

type Screen = 'home' | 'run' | 'summary' | 'history' | 'library'

const newProfile = (): Profile => ({ schema: PROFILE_SCHEMA, pr: 0, bestPr: 0, runs: [] })

// Large, read-only data kept out of reactivity.
let model: RatingModel | null = null
let botGhosts: Ghost[] = []
let playerGhosts: Ghost[] = []

const plain = <T>(x: T): T => JSON.parse(JSON.stringify(toRaw(x))) as T

export const useGame = defineStore('game', {
  state: () => ({
    ready: false,
    loadError: null as string | null,
    screen: 'home' as Screen,
    profile: newProfile(),
    run: null as RunState | null,
    battle: null as ActiveBattle | null,
    lastSummary: null as RunHistoryEntry | null,
    message: null as string | null,
    /** pending board ratings (turn numbers) */
    rating: [] as number[],
    /** `${seed}:${turn}` once the unspent-gold warning was dismissed: not shown again that turn */
    goldWarned: null as string | null,
  }),

  getters: {
    shop: (s): ShopState | null => s.run?.shop ?? null,
    par: () => (turn: number) => (model ? parFor(model, turn) : 0),
  },

  actions: {
    async init() {
      try {
        const data = await loadGameData()
        model = markRaw(data.model)
        botGhosts = markRaw(data.botGhosts)
        const profile = loadLocal<Profile>('profile')
        if (profile?.schema === PROFILE_SCHEMA) this.profile = profile
        const run = loadLocal<RunState>('run')
        if (run && run.schema === RUN_SCHEMA && run.contentVersion === CONTENT_VERSION && run.phase !== 'over') {
          // a run saved mid-battle resumes at the shop of the next turn
          this.run = run
          if (run.phase === 'battle') {
            advance(this.run, CONTENT)
            if (this.run.phase === 'over') this.finishRun()
          }
        }
        playerGhosts = markRaw((await loadJson<Ghost[]>(`ghosts:${CONTENT_VERSION}`)) ?? [])
        this.ready = true
      } catch (err) {
        this.loadError = err instanceof Error ? err.message : String(err)
      }
    },

    flash(msg: string) {
      this.message = msg
      setTimeout(() => {
        if (this.message === msg) this.message = null
      }, 2200)
    },

    persist() {
      saveLocal('profile', plain(this.profile))
      if (this.run) saveLocal('run', plain(this.run))
      else removeLocal('run')
    },

    // ---------- run lifecycle ----------

    /** Ranked run at your rating, or (with `unrankedAt`) an unranked run at that rank's fixed scale. */
    startRun(unrankedAt?: RankName) {
      const seed = `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`
      const mode = unrankedAt ? { unranked: unrankedAt } : {}
      this.run = createRun(CONTENT, seed, Math.round(this.profile.pr), undefined, mode)
      this.battle = null
      this.screen = 'run'
      this.persist()
    },

    resumeRun() {
      if (this.run) this.screen = 'run'
    },

    abandonRun() {
      if (!this.run) return
      this.finishRun()
    },

    // ---------- shop actions ----------

    act(fn: (s: ShopState) => ActionResult) {
      if (!this.run || this.run.phase !== 'shop') return false
      const r = fn(this.run.shop)
      if (!r.ok) this.flash(r.reason)
      this.persist()
      return r.ok
    },
    buy(offer: number) {
      return this.act((s) => buy(s, CONTENT, offer))
    },
    play(bench: number, cell: number) {
      return this.act((s) => play(s, CONTENT, bench, cell))
    },
    move(from: number, to: number) {
      return this.act((s) => moveOnBoard(s, from, to))
    },
    sellBoard(cell: number) {
      return this.act((s) => sellFromBoard(s, CONTENT, cell))
    },
    sellBench(i: number) {
      return this.act((s) => sellFromBench(s, CONTENT, i))
    },
    reroll() {
      return this.act((s) => reroll(s, CONTENT))
    },
    freeze() {
      return this.act((s) => toggleFreeze(s))
    },
    upgrade() {
      return this.act((s) => upgradeTier(s))
    },
    discover(i: number) {
      return this.act((s) => chooseDiscover(s, CONTENT, i))
    },
    arrange() {
      return this.act((s) => {
        s.board = autoArrange(s.board, CONTENT)
        return { ok: true }
      })
    },

    // ---------- battle ----------

    startBattle() {
      if (!this.run || this.run.phase !== 'shop' || !model) return
      if (this.run.shop.discover.length > 0) {
        this.flash('Pick your reward card first')
        return
      }
      const run = this.run
      const turn = run.shop.turn
      const myBoard = lockIn(run, CONTENT)
      const used = new Set(run.battles.map((b) => b.opponentId))
      const pool = [...botGhosts, ...playerGhosts.filter((g) => g.contentVersion === CONTENT_VERSION)]
      const pick = pickOpponent(pool, model, turn, run.scale, createRng(`${run.seed}:opp:${turn}`), used)
      if (!pick) {
        this.flash('No opponents available')
        return
      }
      const par = parFor(model, turn)
      const oppOffset = pick.ghost.rating - par
      const { result, record } = fight(run, CONTENT, pick.ghost, oppOffset)
      // unranked runs never move the player rating
      if (!run.unranked) {
        const delta = ratingDelta(this.profile.pr, oppOffset, battleScore(record.outcome, record.margin, turn))
        record.ratingDelta = delta
        this.profile.pr += delta
        this.profile.bestPr = Math.max(this.profile.bestPr, this.profile.pr)
      }
      this.battle = { result: markRaw(result), record, opponent: markRaw(pick.ghost), myBoard, par }
      this.persist()
      void this.rateMyBoard(run, record, myBoard, turn)
    },

    /** Rates the board you fielded (for the run chart) and adds it to the local ghost pool. */
    async rateMyBoard(run: RunState, record: BattleRecord, board: Board, turn: number) {
      if (!model) return
      this.rating.push(turn)
      try {
        const rating = await rateBoardAsync(model, board, turn, `${run.seed}:rate:${turn}`)
        record.boardRating = rating
        const ghost: Ghost = {
          id: `p:${run.seed}:${turn}`,
          turn,
          board: cloneBoard(board),
          rating,
          source: 'player',
          contentVersion: CONTENT_VERSION,
        }
        const others = playerGhosts.filter((g) => g.turn !== turn)
        const sameTurn = playerGhosts.filter((g) => g.turn === turn).slice(-(PLAYER_GHOSTS_PER_TURN - 1))
        playerGhosts = markRaw([...others, ...sameTurn, ghost])
        void saveJson(`ghosts:${CONTENT_VERSION}`, playerGhosts)
        // the run may already have ended: refresh its history entry with the new rating
        const idx = this.profile.runs.findIndex((r) => r.seed === run.seed)
        if (idx >= 0) {
          const updated = summarize(run, this.profile.runs[idx].ratingAfter, model, this.profile.runs[idx].endedAt)
          this.profile.runs[idx] = updated
          if (this.lastSummary?.seed === run.seed) this.lastSummary = updated
        }
        this.persist()
      } catch {
        // rating is cosmetic; ignore failures
      } finally {
        this.rating = this.rating.filter((t) => t !== turn)
      }
    },

    continueAfterBattle() {
      if (!this.run) return
      this.battle = null
      advance(this.run, CONTENT)
      if (this.run.phase === 'over') this.finishRun()
      this.persist()
    },

    finishRun() {
      if (!this.run || !model) return
      const entry = summarize(this.run, this.profile.pr, model)
      this.profile.runs = [entry, ...this.profile.runs].slice(0, 200)
      this.lastSummary = entry
      this.run = null
      this.battle = null
      this.screen = 'summary'
      this.persist()
    },

    viewRun(seed: string) {
      const entry = this.profile.runs.find((r) => r.seed === seed)
      if (entry) {
        this.lastSummary = entry
        this.screen = 'summary'
      }
    },
  },
})

function summarize(run: RunState, prAfter: number, m: RatingModel, endedAt = new Date().toISOString()): RunHistoryEntry {
  const s = runSummary(run)
  const turns: TurnLog[] = run.battles.map((b) => ({
    turn: b.turn,
    outcome: b.outcome,
    margin: b.margin,
    opponentOffset: Math.round(b.opponentOffset),
    boardOffset: b.boardRating !== undefined ? Math.round(boardOffset(m, b.boardRating, b.turn)) : null,
    ratingDelta: b.ratingDelta ?? 0,
  }))
  const rated = turns.filter((t) => t.boardOffset !== null)
  return {
    seed: run.seed,
    startedAt: run.startedAt,
    endedAt,
    contentVersion: run.contentVersion,
    scale: run.scale,
    ...(run.unranked ? { unranked: { rank: run.unranked.rank } } : {}),
    wins: s.wins,
    losses: s.losses,
    draws: s.draws,
    ratingDelta: s.ratingDelta,
    ratingAfter: prAfter,
    performance: rated.length ? rated.reduce((a, t) => a + (t.boardOffset ?? 0), 0) / rated.length : null,
    opposition: turns.length ? turns.reduce((a, t) => a + t.opponentOffset, 0) / turns.length : 0,
    turns,
  }
}
