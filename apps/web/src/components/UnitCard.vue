<script setup lang="ts">
import { computed } from 'vue'
import { CONTENT } from '@bg/content'
import { statMult, type Keyword } from '@bg/engine'
import { KEYWORD_GLYPH, tribeColor } from '@/lib/ui'

const props = defineProps<{
  cardId: string
  attack?: number
  health?: number
  keywords?: Keyword[]
  gilded?: boolean
  diamond?: boolean
  /** show the card's printed stats instead of instance stats */
  printed?: boolean
}>()

const card = computed(() => CONTENT.cards[props.cardId])
const atk = computed(() => (props.printed ? card.value.attack : props.attack ?? card.value.attack))
const hp = computed(() => (props.printed ? card.value.health : props.health ?? card.value.health))
const kws = computed(() => props.keywords ?? card.value.keywords ?? [])
const hasAbility = computed(() => (card.value.abilities?.length ?? 0) > 0)
const mult = computed(() => statMult({ gilded: !!props.gilded, diamond: props.diamond }))
const buffedAtk = computed(() => !props.printed && atk.value > card.value.attack * mult.value)
const buffedHp = computed(() => !props.printed && hp.value > card.value.health * mult.value)
</script>

<template>
  <div class="unit" :class="{ gilded: gilded && !diamond, diamond }" :style="{ '--tribe': tribeColor(card.tribe) }">
    <div class="top">
      <span class="tier">{{ '•'.repeat(card.tier) }}</span>
      <span v-if="hasAbility" class="ability" title="Has an ability">✦</span>
    </div>
    <div class="name">{{ card.name }}</div>
    <div class="kws">
      <span v-for="k in kws" :key="k" :title="k">{{ KEYWORD_GLYPH[k] }}</span>
    </div>
    <div class="stats tabular">
      <span class="atk" :class="{ buffed: buffedAtk }">{{ atk }}</span>
      <span class="hp" :class="{ buffed: buffedHp }">{{ hp }}</span>
    </div>
  </div>
</template>

<style scoped>
.unit {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: var(--radius-sm);
  background: var(--surface);
  border: 1px solid var(--border);
  border-top: 4px solid var(--tribe);
  box-shadow: var(--shadow);
  display: flex;
  flex-direction: column;
  padding: 3px 4px 4px;
  overflow: hidden;
  user-select: none;
  container-type: size; /* lets the contents tighten up in short cells (battle pages on phones) */
}
.unit.gilded {
  border-color: var(--gold);
  box-shadow: 0 0 0 1px var(--gold), var(--shadow);
  background: linear-gradient(160deg, color-mix(in srgb, var(--gold) 18%, var(--surface)), var(--surface) 60%);
}
.unit.diamond {
  border-color: var(--diamond);
  box-shadow: 0 0 0 1px var(--diamond), 0 0 6px color-mix(in srgb, var(--diamond) 55%, transparent), var(--shadow);
  background: linear-gradient(
    150deg,
    color-mix(in srgb, var(--diamond) 26%, var(--surface)),
    var(--surface) 45%,
    color-mix(in srgb, var(--diamond) 14%, var(--surface))
  );
}
.top {
  display: flex;
  justify-content: space-between;
  font-size: 0.7rem;
  line-height: 1;
  color: var(--tribe);
}
.ability {
  color: var(--accent);
}
.name {
  font-size: 0.72rem;
  font-weight: 600;
  line-height: 1.1;
  margin-top: 2px;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
}
.kws {
  font-size: 0.72rem;
  line-height: 1;
  margin-top: auto;
  min-height: 0.8rem;
  display: flex;
  gap: 1px;
  flex-wrap: wrap;
}
.stats {
  display: flex;
  justify-content: space-between;
  margin-top: 2px;
  font-weight: 800;
  font-size: 0.95rem;
}
.atk,
.hp {
  min-width: 1.5em;
  text-align: center;
  border-radius: 4px;
  padding: 0 3px;
  color: #fff;
}
.atk {
  background: #b5651d;
}
.hp {
  background: #b8323a;
}
.buffed {
  box-shadow: 0 0 0 2px var(--good);
}
/* short cards (battle cells on small screens): one-line name, smaller rows */
@container (max-height: 74px) {
  .top {
    font-size: 0.6rem;
  }
  .name {
    -webkit-line-clamp: 1;
    line-clamp: 1;
    font-size: 0.68rem;
    margin-top: 1px;
  }
  .kws {
    min-height: 0;
    font-size: 0.65rem;
  }
  .stats {
    font-size: 0.82rem;
    margin-top: 1px;
  }
}
</style>
