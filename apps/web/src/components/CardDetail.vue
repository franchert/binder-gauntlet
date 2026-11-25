<script setup lang="ts">
import { computed } from 'vue'
import { CONTENT } from '@bg/content'
import { abilityMult, describeAbility, KEYWORD_HELP, KEYWORD_LABEL, STAT_MULT, type Keyword } from '@bg/engine'
import { tribeColor } from '@/lib/ui'

const props = defineProps<{
  cardId: string
  attack?: number
  health?: number
  keywords?: Keyword[]
  gilded?: boolean
  diamond?: boolean
  /** add a line with the card's Gilded and Diamond stats (library) */
  showRanks?: boolean
}>()

const card = computed(() => CONTENT.cards[props.cardId])
const kws = computed(() => props.keywords ?? card.value.keywords ?? [])
const mult = computed(() => abilityMult({ gilded: !!props.gilded, diamond: props.diamond }))
const abilities = computed(() => (card.value.abilities ?? []).map((a) => describeAbility(a, CONTENT, mult.value)))
const tribeLabel = computed(() => card.value.tribe.charAt(0).toUpperCase() + card.value.tribe.slice(1))
const rankMark = computed(() => (props.diamond ? '◆ ' : props.gilded ? '★ ' : ''))
const ranks = computed(() => {
  const c = card.value
  return [
    { label: 'Gilded', mark: '★', stats: `${c.attack * STAT_MULT[1]}/${c.health * STAT_MULT[1]}` },
    { label: 'Diamond', mark: '◆', stats: `${c.attack * STAT_MULT[2]}/${c.health * STAT_MULT[2]}` },
  ]
})
</script>

<template>
  <div class="detail" :style="{ '--tribe': tribeColor(card.tribe) }">
    <div class="head">
      <strong :class="{ diamond }">{{ rankMark }}{{ card.name }}</strong>
      <span class="meta">{{ tribeLabel }} · Tier {{ card.tier }}<template v-if="card.token"> · Summoned only</template></span>
      <span class="stats tabular">{{ attack ?? card.attack }} / {{ health ?? card.health }}</span>
    </div>
    <ul>
      <li v-for="k in kws" :key="k">
        <b>{{ KEYWORD_LABEL[k] }}</b> — {{ KEYWORD_HELP[k] }}
      </li>
      <li v-for="(a, i) in abilities" :key="i">{{ a }}</li>
      <li v-if="!kws.length && !abilities.length" class="muted">No abilities.</li>
    </ul>
    <div v-if="showRanks && !card.token" class="ranks tabular">
      <span v-for="r in ranks" :key="r.label">
        <span :class="r.label === 'Diamond' ? 'mark-diamond' : 'mark-gilded'">{{ r.mark }}</span> {{ r.label }} {{ r.stats }}
      </span>
      <span class="muted">Diamond abilities ×3, Gilded ×2</span>
    </div>
  </div>
</template>

<style scoped>
.detail {
  background: var(--surface);
  border: 1px solid var(--border);
  border-left: 4px solid var(--tribe);
  border-radius: var(--radius-sm);
  padding: 0.5rem 0.7rem;
  font-size: 0.85rem;
}
.head {
  display: flex;
  gap: 0.5rem;
  align-items: baseline;
  flex-wrap: wrap;
}
.meta {
  color: var(--muted);
  font-size: 0.78rem;
}
.stats {
  margin-left: auto;
  font-weight: 700;
}
ul {
  margin: 0.3rem 0 0;
  padding-left: 1.1rem;
}
li {
  margin: 0.1rem 0;
}
.ranks {
  display: flex;
  flex-wrap: wrap;
  gap: 0.2rem 0.8rem;
  margin-top: 0.35rem;
  padding-top: 0.35rem;
  border-top: 1px solid var(--border);
  font-size: 0.8rem;
}
.mark-gilded {
  color: var(--gold);
}
.mark-diamond,
strong.diamond {
  color: var(--diamond);
}
</style>
