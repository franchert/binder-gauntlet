<script setup lang="ts">
// Per-turn strength vs par: your board's offset and your opponent's. 0 = par (median bot board).
// Two categorical series (validated slot 1 blue / slot 2 orange), legend + direct end labels,
// crosshair tooltip, outcome row under the axis, and a table view.
import { computed, ref } from 'vue'
import type { TurnLog } from '@/stores/game'
import { signed } from '@/lib/ui'

/** ranked = false (unranked run) hides the per-turn rating change, which is always 0 */
const props = withDefaults(defineProps<{ turns: TurnLog[]; ranked?: boolean }>(), { ranked: true })

const W = 340
const H = 200
const M = { top: 14, right: 46, bottom: 34, left: 40 }
const iw = W - M.left - M.right
const ih = H - M.top - M.bottom

const showTable = ref(false)
const hover = ref<number | null>(null)

const values = computed(() => props.turns.flatMap((t) => [t.opponentOffset, t.boardOffset ?? t.opponentOffset, 0]))
const step = computed(() => {
  const span = Math.max(...values.value) - Math.min(...values.value)
  return span > 800 ? 400 : span > 400 ? 200 : span > 160 ? 100 : 50
})
const yMin = computed(() => Math.floor(Math.min(...values.value) / step.value) * step.value)
const yMax = computed(() => Math.ceil(Math.max(...values.value) / step.value) * step.value || step.value)
const ticks = computed(() => {
  const out: number[] = []
  for (let v = yMin.value; v <= yMax.value; v += step.value) out.push(v)
  return out
})
const n = computed(() => Math.max(1, props.turns.length))
const x = (i: number) => M.left + (n.value === 1 ? iw / 2 : (i * iw) / (n.value - 1))
const y = (v: number) => M.top + ih - ((v - yMin.value) / (yMax.value - yMin.value || 1)) * ih

function path(get: (t: TurnLog) => number | null) {
  let d = ''
  let pen = false
  props.turns.forEach((t, i) => {
    const v = get(t)
    if (v === null) {
      pen = false
      return
    }
    d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`
    pen = true
  })
  return d
}
const mine = computed(() => path((t) => t.boardOffset))
const opp = computed(() => path((t) => t.opponentOffset))
const lastMine = computed(() => {
  for (let i = props.turns.length - 1; i >= 0; i -= 1) if (props.turns[i].boardOffset !== null) return i
  return -1
})
const hasMine = computed(() => lastMine.value >= 0)
const colW = computed(() => (n.value === 1 ? iw : iw / (n.value - 1)))
const hovered = computed(() => (hover.value === null ? null : props.turns[hover.value]))
const tipLeft = computed(() => (hover.value === null ? 0 : Math.min(78, Math.max(22, (x(hover.value) / W) * 100))))
const outcomeMark = (o: TurnLog['outcome']) => (o === 'win' ? 'W' : o === 'loss' ? 'L' : 'D')
</script>

<template>
  <figure class="viz-root">
    <figcaption>
      <div class="title">Strength vs par, by turn</div>
      <div class="legend">
        <span><i class="sw s1" />Your board</span>
        <span><i class="sw s2" />Opponent</span>
        <button class="ghost tiny" @click="showTable = !showTable">{{ showTable ? 'Chart' : 'Table' }}</button>
      </div>
    </figcaption>

    <div v-if="!showTable" class="plot" @pointerleave="hover = null">
      <svg :viewBox="`0 0 ${W} ${H}`" role="img" aria-label="Line chart of your board and opponent strength relative to par for each turn">
        <g class="grid">
          <line v-for="t in ticks" :key="t" :x1="M.left" :x2="W - M.right" :y1="y(t)" :y2="y(t)" :class="{ zero: t === 0 }" />
          <text v-for="t in ticks" :key="'l' + t" :x="M.left - 6" :y="y(t) + 3" text-anchor="end">{{ t === 0 ? 'par' : signed(t) }}</text>
        </g>
        <g class="xaxis">
          <template v-for="(t, i) in turns" :key="t.turn">
            <text :x="x(i)" :y="H - M.bottom + 13" text-anchor="middle">{{ t.turn }}</text>
            <text :x="x(i)" :y="H - M.bottom + 26" text-anchor="middle" class="outcome">{{ outcomeMark(t.outcome) }}</text>
          </template>
        </g>
        <line v-if="hover !== null" class="cross" :x1="x(hover)" :x2="x(hover)" :y1="M.top" :y2="M.top + ih" />
        <path :d="opp" class="line s2" />
        <path v-if="hasMine" :d="mine" class="line s1" />
        <template v-for="(t, i) in turns" :key="'m' + t.turn">
          <circle :cx="x(i)" :cy="y(t.opponentOffset)" r="4" class="dot s2" />
          <circle v-if="t.boardOffset !== null" :cx="x(i)" :cy="y(t.boardOffset)" r="4" class="dot s1" />
        </template>
        <text v-if="hasMine" :x="x(lastMine) + 8" :y="y(turns[lastMine].boardOffset!) + 3" class="direct">You</text>
        <text :x="x(turns.length - 1) + 8" :y="y(turns[turns.length - 1].opponentOffset) + 3" class="direct">Opp</text>
        <rect
          v-for="(t, i) in turns"
          :key="'h' + t.turn"
          :x="x(i) - colW / 2"
          :y="M.top"
          :width="colW"
          :height="ih + M.bottom"
          class="hit"
          @pointerenter="hover = i"
          @pointerdown="hover = i"
        />
      </svg>
      <div v-if="hovered" class="tip" :style="{ left: `${tipLeft}%` }">
        <div class="tip-title">Turn {{ hovered.turn }} · {{ hovered.outcome }}</div>
        <div><i class="sw s1" />You {{ hovered.boardOffset === null ? 'rating…' : signed(hovered.boardOffset) }}</div>
        <div><i class="sw s2" />Opp {{ signed(hovered.opponentOffset) }}</div>
        <div v-if="ranked" class="muted">Rating {{ signed(hovered.ratingDelta) }}</div>
      </div>
    </div>

    <table v-else class="table tabular">
      <thead>
        <tr><th>Turn</th><th>Result</th><th>You vs par</th><th>Opp vs par</th><th v-if="ranked">Rating</th></tr>
      </thead>
      <tbody>
        <tr v-for="t in turns" :key="t.turn">
          <td>{{ t.turn }}</td>
          <td>{{ t.outcome }}</td>
          <td>{{ t.boardOffset === null ? '—' : signed(t.boardOffset) }}</td>
          <td>{{ signed(t.opponentOffset) }}</td>
          <td v-if="ranked">{{ signed(t.ratingDelta) }}</td>
        </tr>
      </tbody>
    </table>
  </figure>
</template>

<style scoped>
.viz-root {
  --series-1: #2a78d6;
  --series-2: #eb6834;
  margin: 0;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 10px;
}
@media (prefers-color-scheme: dark) {
  :root:where(:not([data-theme='light'])) .viz-root {
    --series-1: #3987e5;
    --series-2: #d95926;
  }
}
:root[data-theme='dark'] .viz-root {
  --series-1: #3987e5;
  --series-2: #d95926;
}
figcaption {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 4px;
}
.title {
  font-weight: 700;
  font-size: 0.9rem;
}
.legend {
  display: flex;
  gap: 10px;
  align-items: center;
  font-size: 0.8rem;
  color: var(--muted);
}
.sw {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  margin-right: 4px;
  vertical-align: -1px;
}
.sw.s1 {
  background: var(--series-1);
}
.sw.s2 {
  background: var(--series-2);
}
.tiny {
  padding: 0.15rem 0.45rem;
  font-size: 0.75rem;
}
.plot {
  position: relative;
}
svg {
  width: 100%;
  height: auto;
  display: block;
  font-size: 10px;
}
.grid line {
  stroke: var(--border);
  stroke-width: 1;
  opacity: 0.6;
}
.grid line.zero {
  stroke: var(--muted);
  opacity: 0.9;
  stroke-dasharray: 3 3;
}
.grid text,
.xaxis text {
  fill: var(--muted);
}
.xaxis .outcome {
  font-weight: 700;
  fill: var(--text);
}
.line {
  fill: none;
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.line.s1 {
  stroke: var(--series-1);
}
.line.s2 {
  stroke: var(--series-2);
}
.dot {
  stroke: var(--surface);
  stroke-width: 2;
}
.dot.s1 {
  fill: var(--series-1);
}
.dot.s2 {
  fill: var(--series-2);
}
.direct {
  fill: var(--text);
  font-size: 10px;
  font-weight: 600;
}
.cross {
  stroke: var(--muted);
  stroke-width: 1;
}
.hit {
  fill: transparent;
  cursor: crosshair;
}
.tip {
  position: absolute;
  top: 0;
  transform: translateX(-50%);
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 4px 8px;
  font-size: 0.78rem;
  pointer-events: none;
  white-space: nowrap;
  box-shadow: var(--shadow);
}
.tip-title {
  font-weight: 700;
  text-transform: capitalize;
}
.table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.82rem;
}
.table th,
.table td {
  text-align: right;
  padding: 3px 4px;
  border-bottom: 1px solid var(--border);
}
.table th:first-child,
.table td:first-child,
.table td:nth-child(2) {
  text-align: left;
}
</style>
