<script setup lang="ts">
// Replays the engine's battle event log step by step. The engine already decided the outcome;
// this only animates it.
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { CONTENT } from '@bg/content'
import { displayRating, KEYWORD_LABEL, rankFor, TRIGGER_LABEL, type BattleEvent, type UnitSnapshot } from '@bg/engine'
import BinderGrid from '@/components/BinderGrid.vue'
import CardDetail from '@/components/CardDetail.vue'
import CardPopover from '@/components/CardPopover.vue'
import { useGame } from '@/stores/game'
import { signed, type UnitView } from '@/lib/ui'

const game = useGame()
const battle = computed(() => game.battle!)

type Live = UnitSnapshot
const units = reactive(new Map<string, Live>())
const fx = reactive<Record<string, string>>({})
const pops = reactive<Record<string, { text: string; n: number; kind: string }>>({})
const done = ref(false)
const speed = ref(1)
const caption = ref('')
const selected = ref<string | null>(null)
let popN = 0
let cancelled = false

const STEP: Partial<Record<BattleEvent['t'], number>> = {
  attack: 420,
  damage: 260,
  death: 320,
  move: 220,
  summon: 300,
  trigger: 260,
  buff: 220,
  ward: 260,
  keyword: 160,
  unkeyword: 260,
  rebirth: 320,
}

const view = (side: 0 | 1) =>
  computed<UnitView[]>(() =>
    [...units.values()]
      .filter((u) => u.side === side)
      .map((u) => ({ key: u.id, cell: u.cell, cardId: u.cardId, attack: u.attack, health: u.health, keywords: u.keywords, gilded: u.gilded, diamond: u.diamond })),
  )
const mine = view(0)
const theirs = view(1)
const nameOf = (id: string) => {
  const u = units.get(id)
  return u ? `${u.side === 0 ? 'Your' : 'Their'} ${CONTENT.cards[u.cardId].name}` : ''
}

function pop(id: string, text: string, kind: string) {
  pops[id] = { text, n: (popN += 1), kind }
}

function apply(e: BattleEvent) {
  switch (e.t) {
    case 'begin':
      units.clear()
      for (const u of e.units) units.set(u.id, { ...u, keywords: [...u.keywords] })
      caption.value = e.first === 0 ? 'You have more units — you strike first.' : 'They strike first.'
      break
    case 'move': {
      const u = units.get(e.id)
      if (u) u.cell = e.to
      break
    }
    case 'attack':
      fx[e.id] = 'attack'
      fx[e.target] = 'hit'
      caption.value = `${nameOf(e.id)} attacks ${nameOf(e.target)}`
      break
    case 'damage': {
      const u = units.get(e.id)
      if (u) u.health = e.health
      fx[e.id] = 'hit'
      pop(e.id, `-${e.amount}`, 'damage')
      break
    }
    case 'ward': {
      const u = units.get(e.id)
      if (u) u.keywords = u.keywords.filter((k) => k !== 'ward')
      fx[e.id] = 'ward'
      pop(e.id, 'Ward!', 'ward')
      break
    }
    case 'death':
      fx[e.id] = 'dying'
      break
    case 'rebirth': {
      const u = units.get(e.id)
      if (u) {
        u.cell = e.cell
        u.attack = e.attack
        u.health = e.health
        u.keywords = u.keywords.filter((k) => k !== 'rebirth')
        units.set(e.id, u)
      }
      fx[e.id] = 'buff'
      caption.value = `${nameOf(e.id)} returns!`
      break
    }
    case 'summon':
      units.set(e.unit.id, { ...e.unit, keywords: [...e.unit.keywords] })
      fx[e.unit.id] = 'buff'
      break
    case 'buff': {
      const u = units.get(e.id)
      if (u) {
        const da = e.attack - u.attack
        const dh = e.health - u.health
        u.attack = e.attack
        u.health = e.health
        pop(e.id, `+${da}/+${dh}`, 'buff')
        if (e.permanent) caption.value = `${nameOf(e.id)} keeps +${da}/+${dh} for good`
      }
      fx[e.id] = 'buff'
      break
    }
    case 'keyword': {
      const u = units.get(e.id)
      if (u && !u.keywords.includes(e.keyword)) u.keywords = [...u.keywords, e.keyword]
      fx[e.id] = 'buff'
      break
    }
    case 'unkeyword': {
      const u = units.get(e.id)
      if (u) u.keywords = u.keywords.filter((k) => k !== e.keyword)
      fx[e.id] = 'ward'
      pop(e.id, `−${KEYWORD_LABEL[e.keyword]}`, 'ward')
      break
    }
    case 'trigger':
      fx[e.id] = 'trigger'
      caption.value = `${nameOf(e.id)}: ${TRIGGER_LABEL[e.trigger]}`
      break
    case 'end':
      break
  }
}

function settle() {
  for (const [id, cls] of Object.entries(fx)) {
    if (cls === 'dying') units.delete(id)
    delete fx[id]
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function play() {
  for (const e of battle.value.result.events) {
    if (cancelled) return
    apply(e)
    const wait = (STEP[e.t] ?? 0) / speed.value
    if (wait > 0 && speed.value < 99) await sleep(wait)
    settle()
  }
  done.value = true
  caption.value = ''
}

function skip() {
  speed.value = 100
}

onMounted(() => void play())
onBeforeUnmount(() => {
  cancelled = true
})

const outcome = computed(() => battle.value.record.outcome)
const delta = computed(() => battle.value.record.ratingDelta ?? 0)
const oppOffset = computed(() => Math.round(battle.value.record.opponentOffset))
const selectedUnit = computed(() => (selected.value ? units.get(selected.value) ?? null : null))

// inspection popover: anchored to the selected unit's current slot (follows it as the lane collapses);
// opponent units open it above their page, yours below
const popAnchor = computed(() => {
  const u = selectedUnit.value
  if (!u) return null
  return `.binder${u.side === 1 ? '.mirrored' : ':not(.mirrored)'} .slot[data-cell="${u.cell}"]`
})
const popPrefer = computed(() => (selectedUnit.value?.side === 1 ? 'above' : 'below'))
// marks the tapped unit's slot on its page (also reveals its name on the small card)
const selectedCell = (side: 0 | 1) => (selectedUnit.value?.side === side ? selectedUnit.value.cell : null)

function onCell(side: 0 | 1, cell: number) {
  const u = [...units.values()].find((x) => x.side === side && x.cell === cell)
  selected.value = u && selected.value !== u.id ? u.id : null
}
</script>

<template>
  <div class="battle">
    <header class="bar tabular">
      <button class="menu" aria-label="Main menu" @click="game.screen = 'home'">☰</button>
      <span>Turn <b>{{ battle.record.turn }}</b></span>
      <span class="muted">Opponent {{ signed(oppOffset) }} vs par</span>
      <span class="speed">
        <button :class="{ primary: speed === 1 }" @click="speed = 1">1×</button>
        <button :class="{ primary: speed === 2.5 }" @click="speed = 2.5">2×</button>
        <button :disabled="done" @click="skip">Skip</button>
      </span>
    </header>

    <!-- both pages are sized from the viewport height so the whole battle fits on one screen -->
    <div class="field">
      <BinderGrid :units="theirs" mirrored compact :fx="fx" :pops="pops" :selected-cell="selectedCell(1)" label="Opponent" @cell="onCell(1, $event)" />
      <div class="caption" aria-live="polite">{{ caption }}</div>
      <BinderGrid :units="mine" compact :fx="fx" :pops="pops" :selected-cell="selectedCell(0)" label="You" @cell="onCell(0, $event)" />
    </div>

    <CardPopover :anchor="popAnchor" :prefer="popPrefer" @close="selected = null">
      <CardDetail
        v-if="selectedUnit"
        :card-id="selectedUnit.cardId"
        :attack="selectedUnit.attack"
        :health="selectedUnit.health"
        :keywords="selectedUnit.keywords"
        :gilded="selectedUnit.gilded"
        :diamond="selectedUnit.diamond"
      />
    </CardPopover>

    <div v-if="done" class="result" :class="outcome">
      <div class="headline">{{ outcome === 'win' ? 'Victory' : outcome === 'loss' ? 'Defeat' : 'Draw' }}</div>
      <div class="sub tabular">
        <span v-if="outcome !== 'draw'">Margin {{ Math.abs(battle.record.margin) }}</span>
        <span v-if="game.run?.unranked" class="muted">Unranked · {{ game.run.unranked.rank }}</span>
        <span v-else :class="delta >= 0 ? 'good' : 'bad'">Rating {{ signed(delta) }} → {{ displayRating(game.profile.pr) }} ({{ rankFor(game.profile.pr).name }})</span>
        <span v-if="outcome === 'loss'" class="bad">−1 life, {{ game.run?.lives }} left</span>
      </div>
      <button class="primary" @click="game.continueAfterBattle()">Continue</button>
    </div>
  </div>
</template>

<style scoped>
.battle {
  position: relative; /* CardPopover positions itself inside this */
  display: flex;
  flex-direction: column;
  gap: 8px;
}
/* Width chosen so the bar, both compact pages and the result banner fit one screen.
   Measured: field height ≈ 1.9 × width + 35px; ~50px sits above it (top padding + bar; there is no
   app header) and ~80px below (gap + result banner + bottom padding) → width ≈ (100dvh − 175px) / 1.9,
   clamped to 220–340px and never wider than the app. */
.field {
  align-self: center;
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: min(100%, clamp(220px, calc((100vh - 175px) / 1.9), 340px));
  width: min(100%, clamp(220px, calc((100dvh - 175px) / 1.9), 340px));
}
.bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  font-size: 0.85rem;
}
.speed {
  display: flex;
  gap: 4px;
}
.speed button,
.menu {
  padding: 0.25rem 0.5rem;
  font-size: 0.8rem;
}
.caption {
  min-height: 1.3em;
  text-align: center;
  font-size: 0.85rem;
  color: var(--muted);
}
.result {
  position: sticky;
  bottom: 8px;
  z-index: 15; /* above board units (z 1–4) and the card popover (z 10) */
  /* one compact row: headline · details · Continue */
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  background: var(--surface);
  border: 2px solid var(--border);
  border-radius: var(--radius);
  padding: 8px 10px;
  box-shadow: var(--shadow);
}
.result button {
  padding: 0.55rem 0.9rem;
}
.result.win {
  border-color: var(--good);
}
.result.loss {
  border-color: var(--bad);
}
.headline {
  font-size: 1.2rem;
  font-weight: 800;
}
.win .headline {
  color: var(--good);
}
.loss .headline {
  color: var(--bad);
}
.sub {
  display: flex;
  flex-direction: column;
  gap: 1px;
  font-size: 0.75rem;
  line-height: 1.25;
}
</style>
