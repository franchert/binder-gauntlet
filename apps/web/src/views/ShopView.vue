<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { BUY_COST, MAX_TIER, REROLL_COST, RUN_LIVES, RUN_TURNS, SELL_VALUE, type UnitInstance } from '@bg/engine'
import BinderGrid from '@/components/BinderGrid.vue'
import CardDetail from '@/components/CardDetail.vue'
import CardPopover from '@/components/CardPopover.vue'
import UnitCard from '@/components/UnitCard.vue'
import { useGame } from '@/stores/game'
import { useDragDrop, type DropTarget } from '@/lib/dragDrop'
import type { UnitView } from '@/lib/ui'

const game = useGame()
const shop = computed(() => game.run!.shop)

type Sel = { kind: 'offer' | 'bench' | 'board'; index: number } | null
const sel = ref<Sel>(null)

const boardUnits = computed<UnitView[]>(() =>
  shop.value.board.flatMap((u, cell) => (u ? [{ key: u.uid, cell, ...pick(u) }] : [])),
)
const pick = (u: UnitInstance) => ({ cardId: u.cardId, attack: u.attack, health: u.health, keywords: u.keywords, gilded: u.gilded, diamond: u.diamond })

const selectedUnit = computed(() => {
  const s = sel.value
  if (!s) return null
  if (s.kind === 'offer') {
    const o = shop.value.offers[s.index]
    return o ? { cardId: o.cardId } : null
  }
  const u = s.kind === 'bench' ? shop.value.bench[s.index] : shop.value.board[s.index]
  return u ? pick(u) : null
})

const emptyCells = computed(() => shop.value.board.map((u, i) => (u ? -1 : i)).filter((i) => i >= 0))
const targets = computed(() => {
  if (sel.value?.kind === 'bench') return emptyCells.value
  if (sel.value?.kind === 'board') return [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((c) => c !== sel.value!.index)
  return []
})

const handCount = computed(() => shop.value.bench.filter(Boolean).length)
const boardCount = computed(() => shop.value.board.filter(Boolean).length)

function toggle(kind: 'offer' | 'bench' | 'board', index: number) {
  if (dd.clickBlocked()) return
  sel.value = sel.value?.kind === kind && sel.value.index === index ? null : { kind, index }
}

function onCell(cell: number) {
  if (dd.clickBlocked()) return
  const s = sel.value
  if (s?.kind === 'bench') {
    if (!shop.value.board[cell] && game.play(s.index, cell)) sel.value = null
    return
  }
  if (s?.kind === 'board') {
    if (s.index === cell) sel.value = null
    else if (game.move(s.index, cell)) sel.value = { kind: 'board', index: cell }
    return
  }
  if (shop.value.board[cell]) sel.value = { kind: 'board', index: cell }
}

function buySelected() {
  if (sel.value?.kind !== 'offer') return
  const slot = shop.value.bench.findIndex((u) => u === null)
  if (game.buy(sel.value.index)) {
    // select the new hand card so the next tap on the board plays it (unless it tripled away)
    sel.value = slot >= 0 && shop.value.bench[slot] ? { kind: 'bench', index: slot } : null
  }
}

function sellSelected() {
  const s = sel.value
  if (!s) return
  if (s.kind === 'board') game.sellBoard(s.index)
  else if (s.kind === 'bench') game.sellBench(s.index)
  sel.value = null
}

// ---------- drag and drop (alternative to tap-to-select) ----------
type Src = { kind: 'offer' | 'bench' | 'board'; index: number }
const dd = useDragDrop<Src>(onDrop)

function onDrop(src: Src, t: DropTarget) {
  const cell = t.cell
  const emptyCell = cell !== null && !shop.value.board[cell]
  if (src.kind === 'offer') {
    if (t.zone === 'hand') {
      game.buy(src.index)
    } else if (emptyCell) {
      // buy straight onto the page: buy into the hand, then play that card to the cell
      const slot = shop.value.bench.findIndex((u) => u === null)
      if (game.buy(src.index) && slot >= 0 && shop.value.bench[slot]) game.play(slot, cell!)
    }
  } else if (src.kind === 'bench') {
    if (emptyCell) game.play(src.index, cell!)
    else if (t.zone === 'shop') game.sellBench(src.index)
  } else {
    if (cell !== null && cell !== src.index) game.move(src.index, cell)
    else if (t.zone === 'shop') game.sellBoard(src.index)
  }
}

function startDrag(src: Src, e: PointerEvent) {
  dd.start(src, e)
}
// clear tap-selection only once a press really becomes a drag (a plain tap must keep tap-to-swap working)
watch(
  () => !!dd.drag.value,
  (dragging) => {
    if (dragging) sel.value = null
  },
)

const dragSrc = computed(() => dd.drag.value?.src ?? null)
const dragView = computed(() => {
  const src = dragSrc.value
  if (!src) return null
  if (src.kind === 'offer') {
    const o = shop.value.offers[src.index]
    return o ? { cardId: o.cardId, printed: true } : null
  }
  const u = src.kind === 'bench' ? shop.value.bench[src.index] : shop.value.board[src.index]
  return u ? pick(u) : null
})
/** cells a dragged card may land on (drives the board highlight) */
const dragTargets = computed(() => {
  const src = dragSrc.value
  if (!src) return null
  if (src.kind === 'board') return [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((c) => c !== src.index)
  return emptyCells.value
})
const hoverCell = computed(() => {
  const c = dd.target.value.cell
  return c !== null && dragTargets.value?.includes(c) ? c : null
})
const overSell = computed(() => !!dragSrc.value && dragSrc.value.kind !== 'offer' && dd.target.value.zone === 'shop')
const overHand = computed(() => dragSrc.value?.kind === 'offer' && dd.target.value.zone === 'hand')

// Fighting with gold left and an unfrozen shop throws that gold away: warn once per turn
const goldWarning = ref(false)
const warnKey = computed(() => `${game.run!.seed}:${shop.value.turn}`)

function fight() {
  if (shop.value.gold > 0 && !shop.value.frozen && game.goldWarned !== warnKey.value && !shop.value.discover.length) {
    sel.value = null
    goldWarning.value = true
    return
  }
  sel.value = null
  game.startBattle()
}

function dismissGoldWarning(fightNow: boolean) {
  game.goldWarned = warnKey.value
  goldWarning.value = false
  if (fightNow) fight()
}

// the card-inspection popover sits next to the tapped card; board selections anchor to the static
// slot (not the unit) so a move's slide animation doesn't drag the bubble around
const popAnchor = computed(() => {
  const s = sel.value
  if (!s || !selectedUnit.value || dd.drag.value) return null
  return s.kind === 'board' ? `.slot[data-cell="${s.index}"]` : `[data-anchor="${s.kind}-${s.index}"]`
})
const popPrefer = computed(() => {
  const s = sel.value
  return s?.kind === 'offer' || (s?.kind === 'board' && s.index < 3) ? 'below' : 'above'
})

const hint = computed(() => {
  const s = sel.value
  if (!s) return boardCount.value === 0 && handCount.value === 0 ? 'Tap a card in the shop to see it, then buy.' : 'Tap a card to inspect it.'
  if (s.kind === 'bench') return emptyCells.value.length ? 'Tap an empty slot to play it.' : 'Your page is full — sell a unit first.'
  if (s.kind === 'board') return 'Tap another slot to move or swap.'
  return ''
})
</script>

<template>
  <div class="shop">
    <section
      class="row offers"
      :class="{ 'drop-sell': dragSrc && dragSrc.kind !== 'offer', 'drop-hover': overSell }"
      aria-label="Shop"
      data-zone="shop"
    >
      <div v-if="dragSrc && dragSrc.kind !== 'offer'" class="drop-label">Drop here to sell +{{ SELL_VALUE }} ●</div>
      <div
        v-for="(o, i) in shop.offers"
        :key="o.id"
        class="mini"
        :class="{ selected: sel?.kind === 'offer' && sel.index === i, dragging: dragSrc?.kind === 'offer' && dragSrc.index === i }"
        :data-anchor="`offer-${i}`"
        @click="toggle('offer', i)"
        @pointerdown="startDrag({ kind: 'offer', index: i }, $event)"
      >
        <UnitCard :card-id="o.cardId" printed />
      </div>
      <div v-if="!shop.offers.length" class="empty muted">Sold out — reroll for more.</div>
    </section>

    <div class="table">
      <BinderGrid
        :units="boardUnits"
        :selected-cell="sel?.kind === 'board' ? sel.index : null"
        :targets="dragTargets ?? targets"
        :hover-cell="hoverCell"
        :dragging-cell="dragSrc?.kind === 'board' ? dragSrc.index : null"
        label="Your page"
        @cell="onCell"
        @unitdown="(cell, e) => startDrag({ kind: 'board', index: cell }, e)"
      />

      <aside class="side" aria-label="Turn">
        <button class="act" @click="game.screen = 'home'">☰ Menu</button>
        <div class="status tabular">
          <div v-if="game.run!.unranked" class="muted">{{ game.run!.unranked.rank }} · unranked</div>
          <div>Turn <b>{{ shop.turn }}</b><span class="muted">/{{ RUN_TURNS }}</span></div>
          <div class="lives" :title="`${game.run!.lives} lives`">
            {{ '♥'.repeat(game.run!.lives) }}<span class="lost">{{ '♥'.repeat(RUN_LIVES - game.run!.lives) }}</span>
          </div>
          <div class="gold" :title="`${shop.gold} gold`">● {{ shop.gold }}</div>
          <div>Tier <b>{{ shop.tier }}</b></div>
        </div>

        <button class="act" :disabled="shop.tier >= MAX_TIER || shop.gold < shop.upgradeCost" @click="game.upgrade()">
          ⬆ Tier {{ Math.min(MAX_TIER, shop.tier + 1) }}
          <span class="cost">● {{ shop.tier >= MAX_TIER ? '—' : shop.upgradeCost }}</span>
        </button>
        <button class="act" :disabled="shop.gold < REROLL_COST" @click="game.reroll(); sel = null">
          ↻ Reroll <span class="cost">● {{ REROLL_COST }}</span>
        </button>
        <button class="act" :class="{ primary: shop.frozen }" @click="game.freeze()">
          ❄ {{ shop.frozen ? 'Frozen' : 'Freeze' }}
        </button>

        <div class="spacer" />

        <button
          v-if="sel?.kind === 'offer'"
          class="act primary"
          :disabled="shop.gold < BUY_COST || handCount >= 7"
          @click="buySelected"
        >
          Buy <span class="cost">● {{ BUY_COST }}</span>
        </button>
        <button v-else-if="sel" class="act danger" @click="sellSelected">Sell <span class="cost">+{{ SELL_VALUE }} ●</span></button>
        <button v-else class="act" :disabled="boardCount < 2" @click="game.arrange()">Auto-arrange</button>
        <button class="primary fight" @click="fight">Fight ⚔</button>
      </aside>
    </div>

    <section class="row hand" :class="{ 'drop-hover': overHand }" aria-label="Hand" data-zone="hand">
      <span class="hand-label muted">Hand {{ handCount }}/7</span>
      <template v-for="(u, i) in shop.bench" :key="u?.uid ?? 'e' + i">
        <div
          v-if="u"
          class="mini"
          :class="{ selected: sel?.kind === 'bench' && sel.index === i, dragging: dragSrc?.kind === 'bench' && dragSrc.index === i }"
          :data-anchor="`bench-${i}`"
          @click="toggle('bench', i)"
          @pointerdown="startDrag({ kind: 'bench', index: i }, $event)"
        >
          <UnitCard :card-id="u.cardId" :attack="u.attack" :health="u.health" :keywords="u.keywords" :gilded="u.gilded" :diamond="u.diamond" />
        </div>
      </template>
    </section>

    <p v-if="!sel" class="hint muted">{{ hint }}</p>

    <CardPopover :anchor="popAnchor" :prefer="popPrefer" fence=".binder" @close="sel = null">
      <CardDetail v-if="selectedUnit" v-bind="selectedUnit" />
      <p v-if="hint" class="pop-hint muted">{{ hint }}</p>
    </CardPopover>

    <div
      v-if="dd.drag.value && dragView"
      class="drag-ghost"
      :style="{ left: dd.drag.value.x + 'px', top: dd.drag.value.y + 'px' }"
      aria-hidden="true"
    >
      <UnitCard v-bind="dragView" />
    </div>

    <div v-if="shop.discover.length" class="modal" role="dialog" aria-label="Choose a reward">
      <div class="modal-card">
        <h3>{{ shop.discoverKind?.[0] === 'diamond' ? 'Diamond!' : 'Gilded!' }} Choose a card</h3>
        <div class="choices">
          <div v-for="(id, i) in shop.discover[0]" :key="id + i" class="choice">
            <CardDetail :card-id="id" />
            <button class="primary" :disabled="handCount >= 7" @click="game.discover(i)">Take</button>
          </div>
        </div>
        <p v-if="handCount >= 7" class="bad small">Your hand is full — sell a hand card first.</p>
      </div>
    </div>

    <div
      v-if="goldWarning"
      class="modal"
      role="alertdialog"
      aria-labelledby="gold-warn-title"
      @click.self="dismissGoldWarning(false)"
      @keydown.esc="dismissGoldWarning(false)"
    >
      <div class="modal-card warn">
        <h3 id="gold-warn-title">Unspent gold</h3>
        <p>
          You still have <b class="gold tabular">● {{ shop.gold }}</b> and the shop isn't frozen. Gold doesn't carry over
          to the next turn.
        </p>
        <div class="warn-actions">
          <button autofocus @click="dismissGoldWarning(false)">Keep shopping</button>
          <button class="primary" @click="dismissGoldWarning(true)">Fight anyway ⚔</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.shop {
  position: relative; /* CardPopover positions itself inside this */
  display: flex;
  flex-direction: column;
  gap: 10px;
}
/* binder page + narrow turn column side by side */
.table {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 104px;
  gap: 8px;
  align-items: stretch;
}
.side {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.status {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 6px 8px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  font-size: 0.85rem;
}
.lives {
  color: var(--bad);
  letter-spacing: 1px;
}
.lives .lost {
  color: var(--border);
}
/* gold is the number you check most: double the status text size */
.gold {
  color: var(--gold);
  font-weight: 800;
  font-size: 1.7rem;
  line-height: 1.1;
}
.act {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  width: 100%;
  padding: 0.4rem 0.25rem;
  font-size: 0.85rem;
}
.cost {
  color: var(--gold);
  font-weight: 700;
  font-size: 0.78rem;
}
.act.primary .cost {
  color: inherit;
}
.spacer {
  flex: 1;
}
.fight {
  width: 100%;
  font-size: 1.05rem;
  padding: 0.75rem 0.25rem;
}
.row {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding: 2px 2px 4px;
  min-height: 98px;
  align-items: center;
}
.mini {
  flex: 0 0 72px;
  height: 92px;
  cursor: pointer;
  border-radius: var(--radius-sm);
}
.mini {
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
/* new shop offers (rerolls, next turn) and new hand cards slide in */
.offers .mini,
.hand .mini {
  animation: deal 0.22s ease-out backwards;
}
.offers .mini:nth-child(2) { animation-delay: 0.03s; }
.offers .mini:nth-child(3) { animation-delay: 0.06s; }
.offers .mini:nth-child(4) { animation-delay: 0.09s; }
.offers .mini:nth-child(5) { animation-delay: 0.12s; }
.offers .mini:nth-child(6) { animation-delay: 0.15s; }
.offers .mini:nth-child(7) { animation-delay: 0.18s; }
@keyframes deal {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
}
.mini.dragging {
  opacity: 0.35;
}
.offers {
  position: relative;
  border-radius: var(--radius);
  transition: background 0.15s;
}
.offers.drop-sell {
  background: color-mix(in srgb, var(--bad) 10%, transparent);
  outline: 2px dashed color-mix(in srgb, var(--bad) 60%, transparent);
}
.offers.drop-sell .mini {
  opacity: 0.3;
}
.offers.drop-hover {
  background: color-mix(in srgb, var(--bad) 22%, transparent);
}
.drop-label {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  color: var(--bad);
  pointer-events: none;
  z-index: 1;
}
.hand.drop-hover {
  outline: 2px solid var(--accent);
}
.drag-ghost {
  position: fixed;
  width: 72px;
  height: 92px;
  transform: translate(-50%, -65%) rotate(-3deg) scale(1.08);
  pointer-events: none;
  z-index: 50;
  filter: drop-shadow(0 8px 14px rgba(0, 0, 0, 0.35));
}
.mini.selected {
  outline: 3px solid var(--accent);
  outline-offset: 1px;
}
.hand {
  background: var(--surface-2);
  border-radius: var(--radius);
  padding: 4px 6px;
}
.hand-label {
  font-size: 0.72rem;
  writing-mode: vertical-rl;
  transform: rotate(180deg);
}
.empty {
  font-size: 0.85rem;
}
.hint {
  margin: 0 0 calc(8px + env(safe-area-inset-bottom));
  font-size: 0.85rem;
}
.pop-hint {
  margin: 0;
  padding: 0.35rem 0.6rem;
  font-size: 0.8rem;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
}
.small {
  font-size: 0.8rem;
}
.modal {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  z-index: 20;
}
.modal-card {
  background: var(--bg);
  border-radius: var(--radius);
  padding: 14px;
  width: min(480px, 100%);
  max-height: 90vh;
  overflow: auto;
}
.modal-card h3 {
  margin: 0 0 10px;
}
.choices {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.choice {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.choice :deep(.detail) {
  min-height: 0; /* three stacked cards: size to their text */
}
.choice button {
  align-self: flex-end;
}
.modal-card.warn {
  width: min(340px, 100%);
}
.warn p {
  margin: 0 0 14px;
  line-height: 1.4;
}
.warn-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
