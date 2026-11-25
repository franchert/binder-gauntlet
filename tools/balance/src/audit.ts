// npm run cards:audit [-- --tolerance 0.1]
// Flags cards whose static value is outside ±tolerance of their tier budget. Exits 1 if any are flagged.

import { auditCards, BUDGET_TOLERANCE, describeCard } from '@bg/engine'
import { CONTENT } from '@bg/content'
import { argNum } from './args'

const tolerance = argNum('tolerance', BUDGET_TOLERANCE)
const rows = auditCards(CONTENT, tolerance).sort((a, b) => a.tier - b.tier || a.tribe.localeCompare(b.tribe))

let flagged = 0
let tier = 0
for (const r of rows) {
  if (r.tier !== tier) {
    tier = r.tier
    console.log(`\n── Tier ${tier} (budget ${r.budget}) ─────────────────────────────`)
  }
  const card = CONTENT.cards[r.id]
  const pct = `${Math.round((r.ratio - 1) * 100)}%`.padStart(5)
  const mark = r.flag === 'over' ? '▲ OVER ' : r.flag === 'under' ? '▼ UNDER' : '       '
  if (r.flag) flagged += 1
  console.log(
    `${mark} ${r.tribe.padEnd(9)} ${r.name.padEnd(18)} ${`${card.attack}/${card.health}`.padEnd(6)} value ${String(r.value).padStart(5)} ${pct}  ${describeCard(card, CONTENT).join(' | ')}`,
  )
}
console.log(`\n${rows.length} cards, ${flagged} outside ±${Math.round(tolerance * 100)}%`)
process.exit(flagged > 0 ? 1 : 0)
