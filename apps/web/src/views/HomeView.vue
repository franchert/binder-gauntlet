<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { displayRating, rankFor, rankScale, RANKS, RUN_LIVES, RUN_TURNS, type RankName } from '@bg/engine'
import { useGame } from '@/stores/game'
import { signed } from '@/lib/ui'

const game = useGame()
const rank = computed(() => rankFor(game.profile.pr))
const rating = computed(() => displayRating(game.profile.pr))
const recent = computed(() => game.profile.runs.slice(0, 8))
const toNext = computed(() => (rank.value.next ? rank.value.next - rating.value : null))

// unranked run: pick a rank to play the whole run at (defaults to your current rank)
const unrankedPick = ref<RankName>(rank.value.name as RankName)
const ranks = RANKS.map((r) => ({ name: r.name, rating: displayRating(rankScale(r.name)) }))
const ladder = RANKS.map((r) => ({ name: r.name, from: r.min === -Infinity ? null : r.min }))

// ---------- the scene: pixel-art room filling the window, whose objects are the menu ----------
// Boxes are in art pixels. The art covers the window (cropping the overflowing axis, centred), so
// every box is mapped through that scale and clamped to the window: an object cut off by a narrow
// or wide window still keeps a target and a label on screen.
type Spot = 'rank' | 'ranked' | 'unranked' | 'archive' | 'library'
interface Box {
  x: number
  y: number
  w: number
  h: number
}
/** label anchor in art pixels; `align` says which edge of the label sits on `lx` (keeps edge labels on screen) */
interface Label {
  lx: number
  ly: number
  align?: 'left' | 'center' | 'right'
}
type SpotDef = Box & Partial<Label>
interface Art {
  src: string
  w: number
  h: number
  crest: Box
  spots: Record<Spot, SpotDef>
}
const ART: Record<'landscape' | 'portrait', Art> = {
  landscape: {
    src: 'home-landscape.png',
    w: 400,
    h: 224,
    crest: { x: 178, y: 27, w: 44, h: 27 },
    spots: {
      rank: { x: 163, y: 0, w: 74, h: 76 },
      ranked: { x: 148, y: 128, w: 104, h: 50, lx: 200, ly: 186 },
      unranked: { x: 72, y: 140, w: 68, h: 84, lx: 106, ly: 202 },
      library: { x: 0, y: 140, w: 62, h: 84, lx: 3, ly: 212, align: 'left' },
      archive: { x: 342, y: 160, w: 58, h: 64, lx: 397, ly: 212, align: 'right' },
    },
  },
  portrait: {
    src: 'home-portrait.png',
    w: 224,
    h: 400,
    crest: { x: 88, y: 40, w: 48, h: 29 },
    spots: {
      rank: { x: 78, y: 8, w: 70, h: 84 },
      ranked: { x: 66, y: 246, w: 102, h: 48, lx: 117, ly: 304 },
      unranked: { x: 0, y: 255, w: 42, h: 90, lx: 2, ly: 334, align: 'left' },
      library: { x: 0, y: 343, w: 56, h: 57, lx: 2, ly: 390, align: 'left' },
      archive: { x: 188, y: 243, w: 36, h: 62, lx: 222, ly: 252, align: 'right' },
    },
  },
}

const view = reactive({ w: window.innerWidth, h: window.innerHeight })
const onResize = () => {
  view.w = window.innerWidth
  view.h = window.innerHeight
}
onMounted(() => window.addEventListener('resize', onResize))
onBeforeUnmount(() => window.removeEventListener('resize', onResize))

// portrait art when the window is taller than wide, landscape otherwise
const portrait = computed(() => view.h > view.w)
const art = computed(() => ART[portrait.value ? 'portrait' : 'landscape'])
const artUrl = computed(() => `${import.meta.env.BASE_URL}art/home/${art.value.src}`)
/** cover: scale so the art fills both axes, centred */
const fit = computed(() => {
  const a = art.value
  const s = Math.max(view.w / a.w, view.h / a.h)
  return { s, ox: (view.w - a.w * s) / 2, oy: (view.h - a.h * s) / 2 }
})
const imgStyle = computed(() => ({
  left: `${fit.value.ox}px`,
  top: `${fit.value.oy}px`,
  width: `${art.value.w * fit.value.s}px`,
  height: `${art.value.h * fit.value.s}px`,
}))

/** an art box in window pixels, clamped to the window */
function screenBox(b: Box) {
  const { s, ox, oy } = fit.value
  const x0 = Math.max(0, b.x * s + ox)
  const y0 = Math.max(0, b.y * s + oy)
  const x1 = Math.min(view.w, (b.x + b.w) * s + ox)
  const y1 = Math.min(view.h, (b.y + b.h) * s + oy)
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) }
}
const px = (b: Box) => ({ left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` })
const EDGE = 8 // keep labels this far inside the window
const spots = computed(() => {
  const out = {} as Record<Spot, { box: Box; anchor: { x: number; y: number }; label: Record<string, string> }>
  const { s, ox, oy } = fit.value
  for (const [id, d] of Object.entries(art.value.spots) as [Spot, SpotDef][]) {
    const box = screenBox(d)
    const align = d.align ?? 'center'
    const ax = Math.min(view.w - EDGE, Math.max(EDGE, (d.lx ?? d.x + d.w / 2) * s + ox))
    const ay = Math.min(view.h - EDGE - 14, Math.max(EDGE + 14, (d.ly ?? d.y + d.h) * s + oy))
    const shift = align === 'left' ? '0' : align === 'right' ? '-100%' : '-50%'
    // label is a child of the spot button, so its position is relative to the clamped box
    out[id] = {
      box,
      anchor: { x: ax, y: ay },
      label: { left: `${ax - box.x}px`, top: `${ay - box.y}px`, transform: `translate(${shift}, -50%)` },
    }
  }
  return out
})
const crest = computed(() => {
  const { s, ox, oy } = fit.value
  const c = art.value.crest
  const box = { x: c.x * s + ox, y: c.y * s + oy, w: c.w * s, h: c.h * s }
  const clamp = (lo: number, v: number, hi: number) => Math.min(hi, Math.max(lo, v))
  return {
    style: px(box),
    name: `${clamp(9, Math.min(box.h * 0.24, box.w * 0.14), 20)}px`,
    rating: `${clamp(12, Math.min(box.h * 0.48, box.w * 0.3), 44)}px`,
  }
})

// ---------- modals over the scene ----------
type Modal = 'rank' | 'unranked' | 'learn' | 'archive' | 'abandon'
const TITLES: Record<Modal, string> = {
  rank: 'Your rank',
  unranked: 'Unranked run',
  learn: 'How to play',
  archive: 'Archived runs',
  abandon: 'Abandon run?',
}
const modal = ref<Modal | null>(null)
const cardEl = ref<HTMLElement | null>(null)
let returnFocus: HTMLElement | null = null
async function openModal(m: Modal) {
  if (!modal.value) returnFocus = document.activeElement as HTMLElement | null
  modal.value = m
  await nextTick()
  cardEl.value?.focus()
}
function closeModal() {
  modal.value = null
  returnFocus?.focus()
  returnFocus = null
}
const onKey = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && modal.value) closeModal()
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

function ranked() {
  if (game.run) game.resumeRun()
  else game.startRun()
}
function abandon() {
  game.abandonRun()
  modal.value = null
  returnFocus = null
}

const rankedLabel = computed(() => (game.run ? 'Continue run' : 'Ranked run'))
const runSummary = computed(() =>
  game.run
    ? `${game.run.unranked ? `${game.run.unranked.rank} · ` : ''}turn ${game.run.shop.turn} · ${game.run.lives} ♥`
    : null,
)
</script>

<template>
  <div class="home" :class="portrait ? 'portrait' : 'landscape'">
    <img class="art" :src="artUrl" :style="imgStyle" alt="" draggable="false" />

    <!-- banner crest: current rank & rating -->
    <button
      class="spot"
      :style="px(spots.rank.box)"
      :aria-label="`${rank.name} rank, rating ${rating}. Show rank details`"
      aria-haspopup="dialog"
      @click="openModal('rank')"
    ></button>
    <div class="crest" :style="crest.style" aria-hidden="true">
      <span class="crest-rank" :style="{ fontSize: crest.name }">{{ rank.name }}</span>
      <span class="crest-rating tabular" :style="{ fontSize: crest.rating }">{{ rating }}</span>
    </div>

    <button class="spot primary" :style="px(spots.ranked.box)" @click="ranked">
      <span class="label" :style="spots.ranked.label">
        {{ rankedLabel }}<small v-if="runSummary" class="tabular">{{ runSummary }}</small>
      </span>
    </button>
    <button
      v-if="game.run"
      class="chip"
      :style="{ left: `${spots.ranked.anchor.x}px`, top: `${spots.ranked.anchor.y}px` }"
      aria-haspopup="dialog"
      @click="openModal('abandon')"
    >
      Abandon run
    </button>
    <button class="spot" :style="px(spots.unranked.box)" aria-haspopup="dialog" @click="openModal('unranked')">
      <span class="label" :style="spots.unranked.label">Unranked run</span>
    </button>
    <button class="spot" :style="px(spots.archive.box)" aria-haspopup="dialog" @click="openModal('archive')">
      <span class="label" :style="spots.archive.label">Archived runs</span>
    </button>
    <button class="spot" :style="px(spots.library.box)" @click="game.screen = 'library'">
      <span class="label" :style="spots.library.label">Unit library</span>
    </button>
    <button class="info" aria-label="How to play" title="How to play" aria-haspopup="dialog" @click="openModal('learn')">
      i
    </button>

    <div v-if="modal" class="modal" @click.self="closeModal">
      <div
        ref="cardEl"
        class="modal-card"
        :class="{ narrow: modal === 'abandon' }"
        :role="modal === 'abandon' ? 'alertdialog' : 'dialog'"
        aria-modal="true"
        aria-labelledby="home-modal-title"
        tabindex="-1"
      >
        <div class="modal-head">
          <h3 id="home-modal-title">{{ TITLES[modal] }}</h3>
          <button class="ghost small" aria-label="Close" @click="closeModal">✕</button>
        </div>

        <template v-if="modal === 'rank'">
          <div class="hero">
            <div class="rank">{{ rank.name }}</div>
            <div class="rating tabular">{{ rating }}</div>
            <div class="muted small tabular">
              <template v-if="toNext !== null">{{ toNext }} to next rank · </template>best
              {{ displayRating(game.profile.bestPr) }}
            </div>
          </div>
          <ol class="ladder">
            <li v-for="r in ladder" :key="r.name" :class="{ current: r.name === rank.name }">
              <span>{{ r.name }}</span>
              <span class="muted tabular">{{ r.from === null ? 'start' : `${r.from}+` }}</span>
            </li>
          </ol>
          <p class="muted small">
            Ranked runs: {{ RUN_TURNS }} turns, {{ RUN_LIVES }} lives. Opponents are drawn at your rating; beat them
            decisively to climb.
          </p>
        </template>

        <template v-else-if="modal === 'unranked'">
          <template v-if="game.run">
            <p class="muted small">Finish or abandon your current run ({{ runSummary }}) to start an unranked one.</p>
            <div class="actions">
              <button class="ghost danger" @click="openModal('abandon')">Abandon run</button>
              <button class="primary" @click="game.resumeRun()">Continue run</button>
            </div>
          </template>
          <template v-else>
            <p class="muted small">
              Pick a difficulty. Every opponent is drawn at that rank for the whole run, and your rating doesn't move.
            </p>
            <div class="rank-picks" role="radiogroup" aria-label="Unranked difficulty">
              <button
                v-for="r in ranks"
                :key="r.name"
                role="radio"
                :aria-checked="unrankedPick === r.name"
                :class="{ primary: unrankedPick === r.name }"
                @click="unrankedPick = r.name"
              >
                <span>{{ r.name }}</span>
                <span class="pick-rating tabular">{{ r.rating }}</span>
              </button>
            </div>
            <button class="primary" @click="game.startRun(unrankedPick)">Start unranked at {{ unrankedPick }}</button>
          </template>
        </template>

        <template v-else-if="modal === 'archive'">
          <p v-if="!recent.length" class="muted small">No runs yet. Finished runs are kept here.</p>
          <template v-else>
            <button v-for="r in recent" :key="r.seed" class="run-row tabular" @click="game.viewRun(r.seed)">
              <span>{{ new Date(r.endedAt).toLocaleDateString() }}</span>
              <span>{{ r.wins }}W {{ r.losses }}L{{ r.draws ? ` ${r.draws}D` : '' }}</span>
              <span v-if="r.unranked" class="muted">{{ r.unranked.rank }} · unranked</span>
              <span v-else :class="r.ratingDelta >= 0 ? 'good' : 'bad'">{{ signed(r.ratingDelta) }}</span>
            </button>
            <button class="ghost" @click="game.screen = 'history'">All runs ›</button>
          </template>
        </template>

        <template v-else-if="modal === 'abandon'">
          <p class="small">Your current run ({{ runSummary }}) ends now and is recorded as finished.</p>
          <div class="actions">
            <button class="ghost" @click="closeModal">Keep playing</button>
            <button class="primary danger-fill" @click="abandon">Abandon</button>
          </div>
        </template>

        <ul v-else class="howto">
          <li>Each turn: spend gold in the shop, place units on your 3×3 page, then fight automatically.</li>
          <li>Only the front unit of each lane attacks, unless it has <b>Ranged</b>. When a unit dies, the units behind it step forward.</li>
          <li>Sides alternate attacks; within a side, units act front row left→right, then middle, then back.</li>
          <li>Units attack the front enemy in their own lane (or the nearest lane). <b>Guard</b> forces attacks onto it.</li>
          <li>Three copies of a unit merge into a <b>Gilded</b> version (double stats and abilities) and earn a card from the next tier.</li>
          <li>Three Gilded copies merge into a <b>Diamond</b>: 4× stats and 3× abilities, plus another card.</li>
          <li>
            Tap a card, then tap where it goes — or drag it (press and hold on a phone): shop → page or hand to
            buy, hand → page to play, page → page to move, onto the shop row to sell.
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* the whole window, under nothing: the app column's padding and width don't apply here */
.home {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: #1a1410;
  user-select: none;
  -webkit-user-select: none;
  --label-size: clamp(12px, calc(6px + 0.9vmin), 17px);
}
.art {
  position: absolute;
  max-width: none;
  image-rendering: pixelated;
  pointer-events: none;
}

.spot {
  position: absolute;
  padding: 0;
  margin: 0;
  border: none;
  border-radius: 14px;
  background: transparent;
  cursor: pointer;
  color: inherit;
  font: inherit;
}
.spot::before {
  /* hover / focus glow over the object */
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: radial-gradient(closest-side, rgba(255, 226, 140, 0.45), rgba(255, 226, 140, 0) 100%);
  opacity: 0;
  transition: opacity 0.15s;
}
.spot:hover::before,
.spot:focus-visible::before,
.spot:active::before {
  opacity: 1;
}
.spot:focus-visible {
  outline: 2px dashed #fcd45e;
  outline-offset: 2px;
}
.spot.primary::before {
  animation: pulse 2.4s ease-in-out infinite;
}
.spot.primary:hover::before,
.spot.primary:focus-visible::before {
  animation: none;
  opacity: 1;
}
@keyframes pulse {
  0%,
  100% {
    opacity: 0.15;
  }
  50% {
    opacity: 0.75;
  }
}

.label,
.chip {
  position: absolute;
  white-space: nowrap;
  border-radius: 6px;
  color: #fcf5b1;
  font-size: var(--label-size);
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0.02em;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.5);
}
.label {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0.25em 0.6em;
  border: 1px solid rgba(252, 212, 94, 0.55);
  background: rgba(22, 16, 12, 0.82);
  pointer-events: none;
  transition:
    background-color 0.15s,
    border-color 0.15s;
}
.label small {
  font-weight: 500;
  font-size: 0.8em;
  opacity: 0.85;
}
.spot:hover .label,
.spot:focus-visible .label {
  border-color: #fcd45e;
  background: rgba(60, 40, 14, 0.92);
}
.spot.primary .label {
  border-color: #fcd45e;
  background: rgba(70, 46, 10, 0.9);
}
/* "Abandon run", hanging under the Continue label (which is about 2.7em tall, centred on the anchor) */
.chip {
  transform: translate(-50%, calc(1.35em + 6px));
  padding: 0.2em 0.6em;
  font-size: calc(var(--label-size) * 0.82);
  font-weight: 600;
  border: 1px solid rgba(239, 106, 90, 0.6);
  background: rgba(40, 12, 10, 0.85);
  color: #ffc9bf;
}
.chip:hover,
.chip:focus-visible {
  border-color: #ef6a5a;
  background: rgba(80, 20, 14, 0.95);
}

/* "How to play": a round info button pinned to the top-left corner */
.info {
  position: absolute;
  top: calc(env(safe-area-inset-top, 0px) + 10px);
  left: calc(env(safe-area-inset-left, 0px) + 10px);
  z-index: 1;
  display: grid;
  place-items: center;
  /* at least 34px so it stays an easy tap target on phones */
  width: max(34px, calc(var(--label-size) * 2.2));
  height: max(34px, calc(var(--label-size) * 2.2));
  padding: 0;
  border-radius: 50%;
  border: 1px solid rgba(252, 212, 94, 0.55);
  background: rgba(22, 16, 12, 0.82);
  color: #fcf5b1;
  font: italic 800 calc(var(--label-size) * 1.2) / 1 Georgia, 'Times New Roman', serif;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.5);
  cursor: pointer;
}
.info:hover,
.info:focus-visible {
  border-color: #fcd45e;
  background: rgba(60, 40, 14, 0.92);
}
.info:focus-visible {
  outline: 2px dashed #fcd45e;
  outline-offset: 2px;
}

.crest {
  position: absolute;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  color: #fcf5b1;
  text-shadow:
    0 1px 0 #2a1a10,
    0 0 4px rgba(0, 0, 0, 0.6);
  line-height: 1.05;
  text-align: center;
}
.crest-rank {
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
.crest-rating {
  font-weight: 800;
}

/* ---------- modals ---------- */
.modal {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(10, 6, 4, 0.55);
  user-select: text;
  -webkit-user-select: text;
}
.modal-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(440px, 100%);
  max-height: calc(100dvh - 32px);
  overflow: auto;
  padding: 12px 14px 14px;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: 0 10px 40px rgba(0, 0, 0, 0.55);
}
.modal-card:focus {
  outline: none;
}
.modal-card.narrow {
  width: min(340px, 100%);
}
.modal-card p {
  margin: 0;
  line-height: 1.4;
}
.modal-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.modal-head h3 {
  margin: 0;
  font-size: 1.05rem;
}
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
button.danger-fill {
  background: var(--bad);
  border-color: var(--bad);
}
.hero {
  text-align: center;
}
.rank {
  font-size: 0.85rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--accent);
}
.rating {
  font-size: 2.6rem;
  font-weight: 800;
  line-height: 1.1;
}
.ladder {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}
.ladder li {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0.35rem 0.3rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  font-weight: 600;
  font-size: 0.88rem;
}
.ladder li .muted {
  font-size: 0.72rem;
  font-weight: 400;
}
.ladder li.current {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--accent-text);
}
.ladder li.current .muted {
  color: inherit;
  opacity: 0.85;
}
.small {
  font-size: 0.82rem;
}
.rank-picks {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}
.rank-picks button {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0.45rem 0.3rem;
  font-weight: 600;
}
.pick-rating {
  font-size: 0.72rem;
  font-weight: 400;
  opacity: 0.75;
}
.run-row {
  display: grid;
  grid-template-columns: 1fr auto auto;
  gap: 12px;
  width: 100%;
  text-align: left;
}
.howto {
  margin: 0;
  padding-left: 1.2em;
  font-size: 0.88rem;
}
.howto li {
  margin: 4px 0;
}
</style>
