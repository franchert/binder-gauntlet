<script setup lang="ts">
// Unit library: every card grouped by tribe (tabs) and shop tier (rows). Tapping a card opens its
// popover; rows themselves aren't interactive.
import { computed, ref, watch } from 'vue'
import { ACTIVE_TRIBES, ALL_CARDS } from '@bg/content'
import type { CardDef, CardTribe } from '@bg/engine'
import CardDetail from '@/components/CardDetail.vue'
import CardPopover from '@/components/CardPopover.vue'
import UnitCard from '@/components/UnitCard.vue'
import { useGame } from '@/stores/game'
import { tribeColor } from '@/lib/ui'

const game = useGame()
const TABS: CardTribe[] = [...ACTIVE_TRIBES, 'neutral']
const label = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

const tab = ref<CardTribe>(TABS[0])
const selected = ref<string | null>(null)
watch(tab, () => (selected.value = null))

const byName = (a: CardDef, b: CardDef) => a.name.localeCompare(b.name)
const rows = computed(() => {
  const cards = ALL_CARDS.filter((c) => c.tribe === tab.value)
  const out: { key: string; title: string; cards: CardDef[] }[] = []
  for (let tier = 1; tier <= 6; tier += 1) {
    const inTier = cards.filter((c) => !c.token && c.tier === tier).sort(byName)
    if (inTier.length) out.push({ key: `t${tier}`, title: `Tier ${tier}`, cards: inTier })
  }
  const tokens = cards.filter((c) => c.token).sort((a, b) => a.tier - b.tier || byName(a, b))
  if (tokens.length) out.push({ key: 'tokens', title: 'Summoned', cards: tokens })
  return out
})
const count = computed(() => ALL_CARDS.filter((c) => c.tribe === tab.value && !c.token).length)

const toggle = (id: string) => (selected.value = selected.value === id ? null : id)
const popAnchor = computed(() => (selected.value ? `[data-anchor="lib-${selected.value}"]` : null))
</script>

<template>
  <div class="library">
    <div class="head">
      <h2>Unit library</h2>
      <button class="ghost small" @click="game.screen = 'home'">Back</button>
    </div>

    <div class="tabs" role="tablist" aria-label="Tribes">
      <button
        v-for="t in TABS"
        :key="t"
        class="tab"
        role="tab"
        :aria-selected="tab === t"
        :class="{ active: tab === t }"
        :style="{ '--tribe': tribeColor(t) }"
        @click="tab = t"
      >
        {{ label(t) }}
      </button>
    </div>

    <p class="muted small">{{ count }} units · tap a card for its abilities</p>

    <section v-for="r in rows" :key="tab + r.key" class="tier-row">
      <div class="tier-label muted">{{ r.title }}</div>
      <div class="cards">
        <div
          v-for="c in r.cards"
          :key="c.id"
          class="mini"
          :class="{ selected: selected === c.id }"
          :data-anchor="`lib-${c.id}`"
          role="button"
          :aria-label="c.name"
          tabindex="0"
          @click="toggle(c.id)"
          @keydown.enter.prevent="toggle(c.id)"
        >
          <UnitCard :card-id="c.id" printed />
        </div>
      </div>
    </section>

    <CardPopover :anchor="popAnchor" @close="selected = null">
      <CardDetail v-if="selected" :card-id="selected" show-ranks />
    </CardPopover>
  </div>
</template>

<style scoped>
.library {
  position: relative; /* CardPopover positions itself inside this */
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
h2 {
  margin: 0;
  font-size: 1.15rem;
}
.small {
  font-size: 0.82rem;
  margin: 0;
}
.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.tab {
  flex: 1 1 auto;
  padding: 0.4rem 0.6rem;
  font-size: 0.85rem;
  font-weight: 600;
  border-bottom: 3px solid var(--tribe);
}
.tab.active {
  background: color-mix(in srgb, var(--tribe) 22%, var(--surface));
  border-color: var(--tribe);
}
.tier-row {
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr);
  align-items: center;
  gap: 6px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border);
}
.tier-row:last-of-type {
  border-bottom: 0;
}
.tier-label {
  font-size: 0.78rem;
  font-weight: 600;
}
.cards {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.mini {
  flex: 0 0 72px;
  height: 92px;
  cursor: pointer;
  border-radius: var(--radius-sm);
  user-select: none;
  -webkit-user-select: none;
}
.mini.selected {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
</style>
