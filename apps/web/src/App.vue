<script setup lang="ts">
import { onMounted } from 'vue'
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
  <!-- no app header: home is a full-window scene, and every other screen has its own way back -->
  <div class="app">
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
