<script setup lang="ts">
import { computed, ref } from 'vue'
import { displayRating, rankFor, rankScale, RANKS, RUN_LIVES, RUN_TURNS, type RankName } from '@bg/engine'
import { useGame } from '@/stores/game'
import { signed } from '@/lib/ui'

const game = useGame()
const rank = computed(() => rankFor(game.profile.pr))
const rating = computed(() => displayRating(game.profile.pr))
const recent = computed(() => game.profile.runs.slice(0, 5))
const toNext = computed(() => (rank.value.next ? rank.value.next - rating.value : null))

// unranked run: pick a rank to play the whole run at (defaults to your current rank)
const unrankedOpen = ref(false)
const unrankedPick = ref<RankName>(rank.value.name as RankName)
const ranks = RANKS.map((r) => ({ name: r.name, rating: displayRating(rankScale(r.name)) }))
</script>

<template>
  <div class="home">
    <section class="hero">
      <div class="rank">{{ rank.name }}</div>
      <div class="rating tabular">{{ rating }}</div>
      <div class="muted small tabular">
        <template v-if="toNext !== null">{{ toNext }} to next rank · </template>best {{ displayRating(game.profile.bestPr) }}
      </div>
    </section>

    <section class="start">
      <template v-if="game.run">
        <button class="primary big" @click="game.resumeRun()">
          Continue {{ game.run.unranked ? `unranked run (${game.run.unranked.rank})` : 'run' }} · turn
          {{ game.run.shop.turn }}, {{ game.run.lives }} ♥
        </button>
        <button class="ghost danger small" @click="game.abandonRun()">Abandon current run</button>
      </template>
      <template v-else>
        <button class="primary big" @click="game.startRun()">Start a ranked run</button>
        <p class="muted small">
          {{ RUN_TURNS }} turns, {{ RUN_LIVES }} lives. Opponents are drawn at your rating; beat them decisively to climb.
        </p>
        <button class="big" :aria-expanded="unrankedOpen" @click="unrankedOpen = !unrankedOpen">
          Unranked run {{ unrankedOpen ? '▴' : '▾' }}
        </button>
        <div v-if="unrankedOpen" class="unranked">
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
        </div>
      </template>
    </section>

    <button class="library-btn" @click="game.screen = 'library'">
      <span>Unit library</span>
      <span class="muted small">Every unit and its abilities, by tribe ›</span>
    </button>

    <section v-if="recent.length" class="recent">
      <div class="section-head">
        <h3>Recent runs</h3>
        <button class="ghost small" @click="game.screen = 'history'">All runs</button>
      </div>
      <button v-for="r in recent" :key="r.seed" class="run-row tabular" @click="game.viewRun(r.seed)">
        <span>{{ new Date(r.endedAt).toLocaleDateString() }}</span>
        <span>{{ r.wins }}W {{ r.losses }}L{{ r.draws ? ` ${r.draws}D` : '' }}</span>
        <span v-if="r.unranked" class="muted">{{ r.unranked.rank }} · unranked</span>
        <span v-else :class="r.ratingDelta >= 0 ? 'good' : 'bad'">{{ signed(r.ratingDelta) }}</span>
      </button>
    </section>

    <details class="howto">
      <summary>How to play</summary>
      <ul>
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
    </details>
  </div>
</template>

<style scoped>
.home {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.hero {
  text-align: center;
  padding: 20px 10px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}
.rank {
  font-size: 0.85rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--accent);
}
.rating {
  font-size: 3rem;
  font-weight: 800;
  line-height: 1.1;
}
.small {
  font-size: 0.82rem;
}
.start {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  text-align: center;
}
.big {
  width: 100%;
  font-size: 1.1rem;
  padding: 0.8rem;
}
.unranked {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  padding: 10px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}
.unranked p {
  margin: 0;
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
.section-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
h3 {
  margin: 0 0 6px;
  font-size: 1rem;
}
.run-row {
  display: grid;
  grid-template-columns: 1fr auto auto;
  gap: 12px;
  width: 100%;
  text-align: left;
  margin-bottom: 4px;
}
.library-btn {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  width: 100%;
  text-align: left;
  font-weight: 600;
  padding: 0.7rem 0.9rem;
}
.howto {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 8px 12px;
  font-size: 0.88rem;
}
.howto summary {
  cursor: pointer;
  font-weight: 600;
}
.howto li {
  margin: 4px 0;
}
</style>
