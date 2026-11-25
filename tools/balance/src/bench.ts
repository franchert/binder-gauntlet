// npx tsx tools/balance/src/bench.ts — measures battle simulation throughput on late-game bot boards.

import { botPolicies, createRng, playBotRun, simulateBattle } from '@bg/engine'
import { ACTIVE_TRIBES, CONTENT } from '@bg/content'

const policies = botPolicies(ACTIVE_TRIBES)
const t0 = performance.now()
const runs = Array.from({ length: 40 }, (_, i) => playBotRun(CONTENT, policies[i % policies.length], `b${i}`))
const t1 = performance.now()
console.log(`40 bot runs: ${(t1 - t0).toFixed(0)} ms (${((t1 - t0) / 40).toFixed(1)} ms/run)`)

for (const turn of [3, 8, 12]) {
  const boards = runs.map((r) => r.boards[turn - 1])
  const rng = createRng('bench')
  const n = 5000
  const s = performance.now()
  for (let i = 0; i < n; i += 1) {
    simulateBattle(boards[i % boards.length], boards[(i * 7 + 3) % boards.length], CONTENT, rng, { record: false })
  }
  const ms = performance.now() - s
  console.log(`turn ${turn}: ${n} battles in ${ms.toFixed(0)} ms → ${((ms / n) * 1000).toFixed(1)} µs/battle`)
}
