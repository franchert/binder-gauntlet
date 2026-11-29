<script setup lang="ts">
// Large version of UnitCard (same frame, portrait, tier chip and stat pills) with the full card text.
import { computed, ref, watch } from 'vue'
import { CONTENT } from '@bg/content'
import { abilityMult, describeAbility, KEYWORD_HELP, KEYWORD_LABEL, STAT_MULT, statMult, type Keyword } from '@bg/engine'
import { KEYWORD_GLYPH, tribeColor, unitArt } from '@/lib/ui'

const props = defineProps<{
  cardId: string
  attack?: number
  health?: number
  keywords?: Keyword[]
  gilded?: boolean
  diamond?: boolean
  /** show the card's Gilded and Diamond stats between attack and health (library) */
  showRanks?: boolean
}>()

const card = computed(() => CONTENT.cards[props.cardId])
const atk = computed(() => props.attack ?? card.value.attack)
const hp = computed(() => props.health ?? card.value.health)
const kws = computed(() => props.keywords ?? card.value.keywords ?? [])
const mult = computed(() => abilityMult({ gilded: !!props.gilded, diamond: props.diamond }))
const sMult = computed(() => statMult({ gilded: !!props.gilded, diamond: props.diamond }))
const buffedAtk = computed(() => atk.value > card.value.attack * sMult.value)
const buffedHp = computed(() => hp.value > card.value.health * sMult.value)
const abilities = computed(() => (card.value.abilities ?? []).map((a) => describeAbility(a, CONTENT, mult.value)))
const tribeLabel = computed(() => card.value.tribe.charAt(0).toUpperCase() + card.value.tribe.slice(1))
const rankLabel = computed(() => (props.diamond ? '◆ Diamond' : props.gilded ? '★ Gilded' : ''))
const gildedStats = computed(() => `${card.value.attack * STAT_MULT[1]}/${card.value.health * STAT_MULT[1]}`)
const diamondStats = computed(() => `${card.value.attack * STAT_MULT[2]}/${card.value.health * STAT_MULT[2]}`)
// a card without a portrait (new content not drawn yet) falls back to the plain frame
const hasArt = ref(true)
watch(() => props.cardId, () => (hasArt.value = true))
</script>

<template>
  <div
    class="detail"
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
      <span class="meta">
        <span class="tribe">{{ tribeLabel }}</span>
        <template v-if="card.token"> · Summoned only</template>
        <span v-if="rankLabel" class="rank" :class="diamond ? 'mark-diamond' : 'mark-gilded'"> · {{ rankLabel }}</span>
      </span>
      <span class="tier-badge" :title="`Tier ${card.tier}`">T{{ card.tier }}</span>
    </div>
    <div class="name">{{ card.name }}</div>
    <ul class="text">
      <li v-for="k in kws" :key="k" class="kw">
        <span class="glyph" aria-hidden="true">{{ KEYWORD_GLYPH[k] }}</span>
        <span><b>{{ KEYWORD_LABEL[k] }}</b> — {{ KEYWORD_HELP[k] }}</span>
      </li>
      <li v-for="(a, i) in abilities" :key="i" class="ab">
        <span class="glyph ability" aria-hidden="true">✦</span>
        <span>{{ a }}</span>
      </li>
      <li v-if="!kws.length && !abilities.length" class="none">No abilities.</li>
    </ul>
    <div class="stats tabular">
      <span class="atk" :class="{ buffed: buffedAtk }" :title="`Attack ${atk}`">{{ atk }}</span>
      <span v-if="showRanks && !card.token" class="ranks">
        <span class="mark-gilded" :title="`Gilded ${gildedStats}`">{{ gildedStats }}</span>
        <span class="mark-diamond" :title="`Diamond ${diamondStats}`">{{ diamondStats }}</span>
      </span>
      <span class="hp" :class="{ buffed: buffedHp }" :title="`Health ${hp}`">{{ hp }}</span>
    </div>
  </div>
</template>

<style scoped>
.detail {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 315px;
  border-radius: var(--radius);
  background: var(--surface);
  border: 2px solid var(--tribe);
  box-shadow: var(--shadow);
  padding: 0.45rem 0.6rem 2.4rem;
  font-size: 0.85rem;
}
.detail.gilded {
  box-shadow: 0 0 0 2px var(--gold), var(--shadow);
  background: linear-gradient(160deg, color-mix(in srgb, var(--gold) 18%, var(--surface)), var(--surface) 60%);
}
.detail.diamond {
  box-shadow: 0 0 0 2px var(--diamond), 0 0 8px color-mix(in srgb, var(--diamond) 55%, transparent), var(--shadow);
  background: linear-gradient(
    150deg,
    color-mix(in srgb, var(--diamond) 26%, var(--surface)),
    var(--surface) 45%,
    color-mix(in srgb, var(--diamond) 14%, var(--surface))
  );
}
/* portrait fills the card behind the text; dark fades top and bottom keep the header and stats readable */
.art {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 30%;
  border-radius: calc(var(--radius) - 2px);
  image-rendering: pixelated;
  pointer-events: none;
  -webkit-user-drag: none;
}
.detail.has-art::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  border-radius: calc(var(--radius) - 2px);
  background: linear-gradient(
    to bottom,
    rgb(0 0 0 / 0.65) 0,
    rgb(0 0 0 / 0) 30%,
    rgb(0 0 0 / 0) 50%,
    rgb(0 0 0 / 0.75) 100%
  );
}
.detail > :not(.art) {
  position: relative;
  z-index: 2;
}
/* over the portrait the text is always light, whatever the theme; ranks use the bright (dark-theme) tints */
.detail.has-art {
  --gold-ink: #f2c14e;
  --diamond-ink: #7fe3ff;
  color: #fff;
}
.detail.has-art .top,
.detail.has-art .name {
  text-shadow:
    0 1px 1px #000,
    0 0 3px #000;
}
.detail.has-art .meta {
  color: rgb(255 255 255 / 0.8);
}
.top {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.meta {
  color: var(--muted);
  font-size: 0.75rem;
}
.tribe {
  color: var(--tribe);
  font-weight: 700;
}
.tier-badge {
  margin-left: auto;
  font-size: 0.8rem;
  padding: 2px 5px;
  border-radius: 4px;
  text-shadow: none;
}
.name {
  font-size: 1.15rem;
  font-weight: 700;
  line-height: 1.15;
  margin-top: 0.3rem;
}
/* keywords and abilities sit at the bottom of the card, just tall enough for their text */
.text {
  list-style: none;
  margin: auto 0 0.45rem;
  padding: 0.45rem 0 0;
  border-top: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  line-height: 1.3;
}
.detail.has-art .text {
  margin-top: auto;
  padding: 0.4rem 0.5rem;
  border-top: 0;
  border-radius: var(--radius-sm);
  background: rgb(10 8 16 / 0.72);
  backdrop-filter: blur(2px);
}
.none {
  color: var(--muted);
}
.detail.has-art .none {
  color: rgb(255 255 255 / 0.7);
}
.kw,
.ab {
  display: grid;
  grid-template-columns: 1.3em 1fr;
  gap: 0.25rem;
  align-items: baseline;
}
.glyph {
  text-align: center;
}
.ability {
  color: var(--accent);
}
/* attack and health fill the bottom corners, over the tribe border (padding-bottom on .detail clears them);
   the library's Gilded and Diamond stats sit between them */
.detail > .stats {
  position: absolute;
  left: -2px;
  right: -2px;
  bottom: -2px;
  z-index: 3;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  font-weight: 800;
  font-size: 1.25rem;
  line-height: 1.2;
}
.atk,
.hp {
  min-width: 2.1em;
  text-align: center;
  padding: 2px 8px 1px;
  color: #fff;
}
.atk {
  background: var(--atk);
  border-radius: 0 8px 0 var(--radius);
}
.hp {
  background: var(--hp);
  border-radius: 8px 0 var(--radius) 0;
}
.buffed {
  box-shadow: inset 0 0 0 2px var(--good);
}
.ranks {
  display: flex;
  gap: 0.9rem;
  padding-bottom: 4px;
  font-size: 1rem;
}
.detail.has-art .ranks {
  text-shadow:
    0 1px 1px #000,
    0 0 3px #000;
}
.mark-gilded {
  color: var(--gold-ink, var(--gold));
}
.mark-diamond {
  color: var(--diamond-ink, var(--diamond));
}
</style>
