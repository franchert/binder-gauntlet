// Worker thread: runs EvalTasks and H2HTasks posted by pool.ts.
import { parentPort } from 'node:worker_threads'
import { evaluate, headToHead, type EvalTask, type H2HTask } from './tribeEval'

type Msg = { id: number; kind: 'eval'; task: EvalTask } | { id: number; kind: 'h2h'; task: H2HTask }

parentPort!.on('message', (msg: Msg) => {
  try {
    const result = msg.kind === 'eval' ? evaluate(msg.task) : headToHead(msg.task)
    parentPort!.postMessage({ id: msg.id, result })
  } catch (err) {
    parentPort!.postMessage({ id: msg.id, error: err instanceof Error ? err.stack ?? err.message : String(err) })
  }
})
