<script setup lang="ts">
import { computed } from 'vue'
import { displayRating, rankFor } from '@bg/engine'
import RunChart from '@/components/RunChart.vue'
import { useGame } from '@/stores/game'
import { signed } from '@/lib/ui'

const game = useGame()
const s = computed(() => game.lastSummary!)
/** Positive run: your boards were stronger for their turn than the opposition you were matched against. */
const verdict = computed(() => {
  const perf = s.value.performance
  if (perf === null) return null
  const edge = perf - s.value.opposition
  return { edge, positive: edge >= 0 }
})
</script>

<template>
  <div class="summary">
    <section class="card">
      <h2>{{ s.unranked ? `Unranked run complete · ${s.unranked.rank}` : 'Run complete' }}</h2>
      <div class="stats tabular">
        <div><b class="good">{{ s.wins }}</b><span>wins</span></div>
        <div><b class="bad">{{ s.losses }}</b><span>losses</span></div>
        <div><b>{{ s.draws }}</b><span>draws</span></div>
        <div v-if="s.unranked"><b>{{ s.unranked.rank }}</b><span>difficulty</span></div>
        <div v-else>
          <b :class="s.ratingDelta >= 0 ? 'good' : 'bad'">{{ signed(s.ratingDelta) }}</b><span>rating</span>
        </div>
      </div>
      <p class="tabular">
        <template v-if="s.unranked">Unranked: your rating stays <b>{{ displayRating(s.ratingAfter) }}</b>.</template>
        <template v-else>Rating now <b>{{ displayRating(s.ratingAfter) }}</b> ({{ rankFor(s.ratingAfter).name }}).</template>
        <template v-if="verdict">
          Your boards averaged <b>{{ signed(s.performance!) }}</b> vs par against opposition at
          <b>{{ signed(s.opposition) }}</b> —
          <span :class="verdict.positive ? 'good' : 'bad'">{{ verdict.positive ? 'a positive run' : 'outmatched this time' }}</span>.
        </template>
        <span v-else class="muted">Board ratings are still being calculated…</span>
      </p>
    </section>

    <RunChart v-if="s.turns.length" :turns="s.turns" :ranked="!s.unranked" />

    <div class="actions">
      <button class="ghost" @click="game.screen = 'home'">Home</button>
      <button v-if="game.run" class="primary" @click="game.resumeRun()">Continue run</button>
      <button v-else-if="s.unranked" class="primary" @click="game.startRun(s.unranked.rank)">
        Again at {{ s.unranked.rank }}
      </button>
      <button v-else class="primary" @click="game.startRun()">New ranked run</button>
    </div>
  </div>
</template>

<style scoped>
.summary {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 12px;
}
h2 {
  margin: 0 0 8px;
}
.stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  text-align: center;
  gap: 6px;
}
.stats b {
  display: block;
  font-size: 1.6rem;
}
.stats span {
  font-size: 0.75rem;
  color: var(--muted);
}
p {
  font-size: 0.9rem;
  margin: 10px 0 0;
}
.actions {
  display: flex;
  gap: 8px;
}
.actions button {
  flex: 1;
}
</style>
