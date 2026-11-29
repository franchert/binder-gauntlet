<script setup lang="ts">
import { onMounted } from 'vue'
import { displayRating } from '@bg/engine'
import { useGame } from '@/stores/game'
import BattleView from '@/views/BattleView.vue'
import HistoryView from '@/views/HistoryView.vue'
import HomeView from '@/views/HomeView.vue'
import LibraryView from '@/views/LibraryView.vue'
import ShopView from '@/views/ShopView.vue'
import SummaryView from '@/views/SummaryView.vue'

const game = useGame()
onMounted(() => void game.init())
</script>

<template>
  <div class="app">
    <header class="top">
      <button class="ghost brand" @click="game.screen = 'home'">Binder Gauntlet</button>
      <div class="top-right">
        <button v-if="game.ready && game.screen === 'run' && game.run" class="ghost menu" @click="game.screen = 'home'">
          Main menu
        </button>
        <span v-if="game.ready && game.screen === 'run' && game.run?.unranked" class="muted">
          Unranked · {{ game.run.unranked.rank }}
        </span>
        <span v-else-if="game.ready" class="muted tabular">{{ displayRating(game.profile.pr) }}</span>
      </div>
    </header>

    <main>
      <p v-if="game.loadError" class="bad">{{ game.loadError }}</p>
      <p v-else-if="!game.ready" class="muted">Loading…</p>
      <template v-else>
        <HomeView v-if="game.screen === 'home'" />
        <template v-else-if="game.screen === 'run' && game.run">
          <BattleView v-if="game.battle" :key="game.battle.record.turn" />
          <ShopView v-else />
        </template>
        <SummaryView v-else-if="game.screen === 'summary' && game.lastSummary" />
        <HistoryView v-else-if="game.screen === 'history'" />
        <LibraryView v-else-if="game.screen === 'library'" />
        <HomeView v-else />
      </template>
    </main>

    <div v-if="game.message" class="toast" role="status">{{ game.message }}</div>
  </div>
</template>

<style scoped>
.app {
  max-width: 480px;
  margin: 0 auto;
  padding: 8px 16px 16px;
}
.top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}
.top-right {
  display: flex;
  align-items: center;
  gap: 10px;
}
.menu {
  padding: 0.25rem 0.6rem;
  font-size: 0.8rem;
}
.brand {
  border: none;
  padding: 0.3rem 0;
  font-weight: 800;
  font-size: 1.05rem;
  letter-spacing: 0.02em;
}
.toast {
  position: fixed;
  left: 50%;
  bottom: calc(16px + env(safe-area-inset-bottom));
  transform: translateX(-50%);
  background: var(--text);
  color: var(--bg);
  padding: 8px 14px;
  border-radius: 999px;
  font-size: 0.85rem;
  z-index: 30;
  max-width: calc(100% - 32px);
}
</style>
