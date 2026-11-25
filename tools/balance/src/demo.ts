// npm run demo [-- --seed 42 --policy committed-wildkin --vs value]
// Plays a bot run and fights each turn's board against another bot's board from the same turn.

import { botPolicies, createRng, playBotRun, simulateBattle } from '@bg/engine'
import { ACTIVE_TRIBES, CONTENT } from '@bg/content'
import { argStr } from './args'
import { boardLine } from './format'

const seed = argStr('seed', '42')
const policies = botPolicies(ACTIVE_TRIBES)
const pick = (id: string) => {
  const p = policies.find((x) => x.id === id)
  if (!p) throw new Error(`Unknown policy ${id}. Options: ${policies.map((x) => x.id).join(', ')}`)
  return p
}
const me = pick(argStr('policy', 'committed-wildkin'))
const them = pick(argStr('vs', 'value'))

const mine = playBotRun(CONTENT, me, seed)
const theirs = playBotRun(CONTENT, them, `${seed}:opp`)

console.log(`${me.id} vs ${them.id} (seed ${seed})\n`)
mine.boards.forEach((board, i) => {
  const r = simulateBattle(board, theirs.boards[i], CONTENT, createRng(`${seed}:${i}`), { record: false })
  const res = r.winner === 0 ? 'WIN ' : r.winner === 1 ? 'LOSS' : 'DRAW'
  console.log(`T${String(i + 1).padStart(2)} tier ${mine.tiers[i]}  ${res} (margin ${r.margin}, ${r.activations} acts)`)
  console.log(`   me:  ${boardLine(board, CONTENT)}`)
  console.log(`   opp: ${boardLine(theirs.boards[i], CONTENT)}`)
})
