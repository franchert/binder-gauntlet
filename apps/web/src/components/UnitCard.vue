<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { CONTENT } from '@bg/content'
import { statMult, type Keyword } from '@bg/engine'
import { KEYWORD_GLYPH, tribeColor, unitArt } from '@/lib/ui'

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
// a card without a portrait (new content not drawn yet) falls back to the plain frame
const hasArt = ref(true)
watch(() => props.cardId, () => (hasArt.value = true))
</script>

<template>
  <div
    class="unit"
    :class="{ gilded: gilded && !diamond, diamond, 'has-art': hasArt }"
    :style="{ '--tribe': tribeColor(card.tribe) }"
  >
    <img
      v-if="hasArt"
      class="art"
      :src="unitArt(cardId)"
      alt=""
      draggable="false"
      decoding="async"
      @error="hasArt = false"
    />
    <div class="top">
      <span v-if="hasAbility" class="ability" title="Has an ability">✦</span>
      <span class="tier-badge" :title="`Tier ${card.tier}`">T{{ card.tier }}</span>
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
  border: 2px solid var(--tribe);
  box-shadow: var(--shadow);
  display: flex;
  flex-direction: column;
  padding: 2px 3px 3px;
  /* no overflow clipping here: the stat corners sit on top of the border. The art clips itself. */
  user-select: none;
  container-type: size; /* lets the contents tighten up in short cells (battle pages on phones) */
}
/* rank shows as a ring outside the tribe border, so the tribe colour stays visible */
.unit.gilded {
  box-shadow: 0 0 0 2px var(--gold), var(--shadow);
  background: linear-gradient(160deg, color-mix(in srgb, var(--gold) 18%, var(--surface)), var(--surface) 60%);
}
.unit.diamond {
  box-shadow: 0 0 0 2px var(--diamond), 0 0 6px color-mix(in srgb, var(--diamond) 55%, transparent), var(--shadow);
  background: linear-gradient(
    150deg,
    color-mix(in srgb, var(--diamond) 26%, var(--surface)),
    var(--surface) 45%,
    color-mix(in srgb, var(--diamond) 14%, var(--surface))
  );
}
/* portrait fills the card behind the text; dark fades top and bottom keep name, keywords and stats readable */
.art {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: calc(var(--radius-sm) - 2px);
  image-rendering: pixelated;
  pointer-events: none;
  -webkit-user-drag: none;
}
.unit.has-art::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  border-radius: calc(var(--radius-sm) - 2px);
  background: linear-gradient(
    to bottom,
    rgb(0 0 0 / 0.62) 0,
    rgb(0 0 0 / 0) 34%,
    rgb(0 0 0 / 0) 60%,
    rgb(0 0 0 / 0.7) 100%
  );
}
.unit > :not(.art) {
  position: relative;
  z-index: 2;
}
.unit.has-art .name,
.unit.has-art .kws {
  color: #fff;
}
.unit.has-art .name,
.unit.has-art .kws,
.unit.has-art .ability {
  text-shadow:
    0 1px 1px #000,
    0 0 3px #000;
}
.top {
  display: flex;
  align-items: center;
  font-size: 0.7rem;
  line-height: 1;
}
.ability {
  color: var(--accent);
}
.tier-badge {
  margin-left: auto;
  font-size: 0.6rem;
}
/* the portrait identifies the unit; its name shows on hover (mouse) or when the card is tapped/selected.
   It keeps its space (opacity, not display) so revealing it doesn't shift the card. */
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
.unit.has-art .name {
  opacity: 0;
  transition: opacity 0.12s;
}
@media (hover: hover) {
  .unit.has-art:hover .name {
    opacity: 1;
  }
}
/* `.selected` is on the wrapper in the parent view (shop/library .mini, BinderGrid .unit-wrap); scoped CSS
   only tags the last compound (.name), so the ancestor matches without :global (which drops the rest) */
.selected .unit.has-art .name {
  opacity: 1;
}
.kws {
  font-size: 0.72rem;
  line-height: 1;
  margin-top: auto;
  margin-bottom: 1.15rem; /* clear the stat corners */
  min-height: 0.8rem;
  overflow: hidden;
  display: flex;
  gap: 1px;
  flex-wrap: wrap;
}
/* attack and health fill the bottom corners, over the tribe border */
.unit > .stats {
  position: absolute;
  left: -2px;
  right: -2px;
  bottom: -2px;
  z-index: 3;
  display: flex;
  justify-content: space-between;
  font-weight: 800;
  font-size: 0.95rem;
  line-height: 1.15;
  pointer-events: none;
}
.atk,
.hp {
  min-width: 1.6em;
  text-align: center;
  padding: 1px 4px 0;
  color: #fff;
}
.atk {
  background: var(--atk);
  border-radius: 0 5px 0 var(--radius-sm);
}
.hp {
  background: var(--hp);
  border-radius: 5px 0 var(--radius-sm) 0;
}
.buffed {
  box-shadow: inset 0 0 0 2px var(--good);
}
/* short cards (battle cells on small screens): one-line name, smaller rows */
@container (max-height: 74px) {
  .top {
    font-size: 0.6rem;
  }
  .tier-badge {
    font-size: 0.52rem;
    padding: 1px 2px;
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
    margin-bottom: 0.95rem;
  }
  .unit > .stats {
    font-size: 0.82rem;
  }
}
</style>
