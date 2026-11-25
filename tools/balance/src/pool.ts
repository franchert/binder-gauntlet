// Worker pool for tribe evaluations: splits work into tasks and runs them across CPU cores (one
// worker per core minus one). Workers inherit tsx from the parent's execArgv.
// Stopping a parent process from a shell wrapper on Windows can orphan it (see CLAUDE.md).

import { availableParallelism } from 'node:os'
import { Worker } from 'node:worker_threads'
import type { Tribe } from '@bg/engine'
import {
  CHECKPOINTS,
  h2hTable,
  peakBoards,
  type EvalResult,
  type EvalTask,
  type H2HResult,
  type H2HTable,
  type H2HTask,
  type StatOverrides,
} from './tribeEval'

type Job = { id: number; kind: 'eval'; task: EvalTask } | { id: number; kind: 'h2h'; task: H2HTask }

export class EvalPool {
  private workers: Worker[] = []
  private idle: Worker[] = []
  private queue: Job[] = []
  private pending = new Map<number, { resolve: (r: unknown) => void; reject: (e: Error) => void }>()
  private nextId = 0

  constructor(size = Math.max(1, availableParallelism() - 1)) {
    for (let i = 0; i < size; i += 1) {
      const w = new Worker(new URL('./evalWorker.ts', import.meta.url))
      w.on('message', (msg: { id: number; result?: unknown; error?: string }) => {
        const p = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        if (msg.error) p?.reject(new Error(msg.error))
        else p?.resolve(msg.result)
        this.idle.push(w)
        this.pump()
      })
      w.on('error', (err) => {
        for (const p of this.pending.values()) p.reject(err)
        this.pending.clear()
      })
      this.workers.push(w)
      this.idle.push(w)
    }
  }

  get size() {
    return this.workers.length
  }

  private pump() {
    while (this.idle.length && this.queue.length) {
      const w = this.idle.pop()!
      w.postMessage(this.queue.shift()!)
    }
  }

  private submit<T>(job: Omit<Job, 'id'>): Promise<T> {
    return new Promise((resolve, reject) => {
      const id = (this.nextId += 1)
      this.pending.set(id, { resolve: resolve as (r: unknown) => void, reject })
      this.queue.push({ ...job, id } as Job)
      this.pump()
    })
  }

  /** Evaluates every tribe over `n` runs (seeds `${seedPrefix}0..n-1`), merged per tribe. */
  async evaluateTribes(tribes: Tribe[], n: number, seedPrefix: string, overrides: StatOverrides, opts: { quick?: boolean; chunk?: number } = {}): Promise<EvalResult[]> {
    const chunk = opts.chunk ?? 25
    const jobs: Promise<EvalResult>[] = []
    for (const tribe of tribes) {
      for (let start = 0; start < n; start += chunk) {
        const seeds = Array.from({ length: Math.min(chunk, n - start) }, (_, k) => `${seedPrefix}${start + k}`)
        jobs.push(this.submit({ kind: 'eval', task: { tribe, seeds, overrides, ratingSeed: seedPrefix, quick: opts.quick } }))
      }
    }
    const parts = await Promise.all(jobs)
    return tribes.map((tribe) => ({ tribe, boards: parts.filter((p) => p.tribe === tribe).flatMap((p) => p.boards) }))
  }

  /** Peak boards of every tribe pair fight each other at every checkpoint. */
  async headToHead(results: EvalResult[], peaks: number, seed: string, overrides: StatOverrides): Promise<H2HTable> {
    const jobs: Promise<H2HResult>[] = []
    for (const t of CHECKPOINTS) {
      for (let i = 0; i < results.length; i += 1) {
        for (let j = i + 1; j < results.length; j += 1) {
          jobs.push(
            this.submit({
              kind: 'h2h',
              task: {
                turn: t,
                a: results[i].tribe,
                b: results[j].tribe,
                boardsA: peakBoards(results[i], t, peaks),
                boardsB: peakBoards(results[j], t, peaks),
                overrides,
                seed,
              },
            }),
          )
        }
      }
    }
    return h2hTable(await Promise.all(jobs), results.map((r) => r.tribe))
  }

  async close() {
    await Promise.all(this.workers.map((w) => w.terminate()))
  }
}
