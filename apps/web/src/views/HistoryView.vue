<script setup lang="ts">
import { displayRating } from '@bg/engine'
import { useGame } from '@/stores/game'
import { signed } from '@/lib/ui'

const game = useGame()
</script>

<template>
  <div class="history">
    <div class="head">
      <h2>All runs</h2>
      <button class="ghost" @click="game.screen = 'home'">Back</button>
    </div>
    <p v-if="!game.profile.runs.length" class="muted">No runs yet.</p>
    <table v-else class="tabular">
      <thead>
        <tr><th>Date</th><th>Record</th><th>Boards vs par</th><th>Rating</th></tr>
      </thead>
      <tbody>
        <tr v-for="r in game.profile.runs" :key="r.seed" @click="game.viewRun(r.seed)">
          <td>{{ new Date(r.endedAt).toLocaleDateString() }}</td>
          <td>{{ r.wins }}-{{ r.losses }}{{ r.draws ? `-${r.draws}` : '' }}</td>
          <td>{{ r.performance === null ? '—' : signed(r.performance) }}</td>
          <td v-if="r.unranked" class="muted">{{ r.unranked.rank }} · unranked</td>
          <td v-else>
            {{ displayRating(r.ratingAfter) }}
            <span :class="r.ratingDelta >= 0 ? 'good' : 'bad'">({{ signed(r.ratingDelta) }})</span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.85rem;
  background: var(--surface);
  border-radius: var(--radius);
}
th,
td {
  padding: 6px;
  text-align: right;
  border-bottom: 1px solid var(--border);
}
th:first-child,
td:first-child {
  text-align: left;
}
tbody tr {
  cursor: pointer;
}
</style>
