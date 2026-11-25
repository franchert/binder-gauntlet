<script setup lang="ts">
// 3x3 binder page. Units are absolutely positioned by cell so moves/collapses animate.
// `mirrored` puts the front row at the bottom (the opponent's page, facing yours).
import UnitCard from './UnitCard.vue'
import type { UnitView } from '@/lib/ui'

const props = defineProps<{
  units: UnitView[]
  mirrored?: boolean
  selectedCell?: number | null
  /** cells to highlight as valid drop targets */
  targets?: number[]
  /** per-unit effect class: attack | hit | ward | trigger | buff | dying */
  fx?: Record<string, string>
  /** per-unit floating text (damage / buff numbers) */
  pops?: Record<string, { text: string; n: number; kind: string }>
  compact?: boolean
  label?: string
  /** drag-and-drop: the cell under the pointer, and the cell whose unit is being dragged */
  hoverCell?: number | null
  draggingCell?: number | null
}>()

const emit = defineEmits<{
  (e: 'cell', cell: number): void
  /** pointer pressed on a unit (start of a possible drag) */
  (e: 'unitdown', cell: number, ev: PointerEvent): void
}>()

const rowOf = (cell: number) => Math.floor(cell / 3)
const laneOf = (cell: number) => cell % 3
const displayRow = (cell: number) => (props.mirrored ? 2 - rowOf(cell) : rowOf(cell))
const pos = (cell: number) => ({
  left: `calc(${laneOf(cell)} * (100% + var(--gap)) / 3)`,
  top: `calc(${displayRow(cell)} * (100% + var(--gap)) / 3)`,
})
const slots = [0, 1, 2, 3, 4, 5, 6, 7, 8]
const rowName = ['Front', 'Middle', 'Back']
</script>

<template>
  <div class="binder" :class="{ compact, mirrored }">
    <div v-if="label" class="label">{{ label }}</div>
    <div class="page">
      <div class="rings" aria-hidden="true"><i /><i /><i /></div>
      <div class="grid">
        <button
          v-for="cell in slots"
          :key="'s' + cell"
          class="slot"
          :class="{ selected: selectedCell === cell, target: targets?.includes(cell), hover: hoverCell === cell }"
          :style="pos(cell)"
          :data-cell="cell"
          :aria-label="`${rowName[rowOf(cell)]} row, lane ${laneOf(cell) + 1}`"
          @click="emit('cell', cell)"
        >
          <span class="slot-label">{{ rowName[rowOf(cell)] }}</span>
        </button>
        <div
          v-for="u in units"
          :key="u.key"
          class="unit-wrap"
          :class="[fx?.[u.key], { selected: selectedCell === u.cell, hover: hoverCell === u.cell, dragging: draggingCell === u.cell }]"
          :style="pos(u.cell)"
          :data-cell="u.cell"
          @click="emit('cell', u.cell)"
          @pointerdown="emit('unitdown', u.cell, $event)"
        >
          <UnitCard :card-id="u.cardId" :attack="u.attack" :health="u.health" :keywords="u.keywords" :gilded="u.gilded" :diamond="u.diamond" />
          <span v-if="pops?.[u.key]" :key="pops[u.key].n" class="pop" :class="pops[u.key].kind">{{ pops[u.key].text }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.binder {
  --gap: 6px;
  width: 100%;
}
.label {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--muted);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  margin: 0 0 4px 22px;
}
.page {
  position: relative;
  padding: 6px 6px 6px 22px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}
.rings {
  position: absolute;
  left: 5px;
  top: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-around;
}
.rings i {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: var(--bg);
  border: 1px solid var(--slot-ring);
}
.grid {
  position: relative;
  width: 100%;
  aspect-ratio: 3 / 3.75;
}
.compact .grid {
  aspect-ratio: 3 / 2.85;
}
.slot,
.unit-wrap {
  position: absolute;
  width: calc((100% - 2 * var(--gap)) / 3);
  height: calc((100% - 2 * var(--gap)) / 3);
}
.slot {
  padding: 0;
  border: 1px dashed var(--slot-ring);
  background: var(--slot);
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
}
.slot-label {
  font-size: 0.65rem;
  color: var(--muted);
  opacity: 0.6;
}
.slot.target {
  border: 2px solid var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, var(--slot));
}
.slot.hover,
.unit-wrap.hover {
  outline: 3px solid var(--accent);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}
.unit-wrap.hover {
  transform: scale(0.94);
}
.unit-wrap.dragging {
  opacity: 0.35;
}
.slot.selected,
.unit-wrap.selected {
  outline: 3px solid var(--accent);
  outline-offset: 1px;
  border-radius: var(--radius-sm);
}
.unit-wrap {
  transition:
    left 0.28s ease,
    top 0.28s ease,
    transform 0.18s ease,
    opacity 0.3s ease;
  cursor: pointer;
  z-index: 1;
  /* long-press drags on phones: no text selection / iOS callout */
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
/* attackers lunge toward the other page: up for yours, down for the mirrored opponent page */
.unit-wrap.attack {
  transform: translateY(-12%) scale(1.08);
  z-index: 3;
}
.mirrored .unit-wrap.attack {
  transform: translateY(12%) scale(1.08);
}
/* a unit appearing on the page (played, summoned, reborn, or the page first shown) lands */
.unit-wrap {
  animation: land 0.26s ease-out;
}
@keyframes land {
  from {
    opacity: 0;
    transform: translateY(-10px) scale(1.12);
  }
}
.unit-wrap.hit {
  animation: shake 0.3s;
}
.unit-wrap.ward {
  filter: drop-shadow(0 0 6px #7fd7ff);
}
.unit-wrap.trigger {
  filter: drop-shadow(0 0 6px var(--accent));
}
.unit-wrap.buff {
  filter: drop-shadow(0 0 6px var(--good));
}
.unit-wrap.dying {
  opacity: 0;
  transform: scale(0.7);
}
.pop {
  position: absolute;
  left: 50%;
  top: 30%;
  transform: translateX(-50%);
  font-weight: 900;
  font-size: 1.3rem;
  pointer-events: none;
  text-shadow:
    0 0 3px #000,
    0 0 6px #000;
  animation: rise 0.9s ease-out forwards;
  z-index: 4;
}
.pop.damage {
  color: #ff6b5e;
}
.pop.buff {
  color: #6fe39a;
}
.pop.ward {
  color: #8fdcff;
}
@keyframes rise {
  from {
    opacity: 1;
    transform: translate(-50%, 0);
  }
  to {
    opacity: 0;
    transform: translate(-50%, -28px);
  }
}
@keyframes shake {
  0%,
  100% {
    translate: 0;
  }
  25% {
    translate: -4px;
  }
  75% {
    translate: 4px;
  }
}
</style>
