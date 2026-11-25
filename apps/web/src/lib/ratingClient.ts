// Promise wrapper around the rating worker, with a main-thread fallback.

import { CONTENT } from '@bg/content'
import { createRng, rateBoard, type Board, type RatingModel } from '@bg/engine'
import { ghostsUrl } from './data'
import type { WorkerRequest, WorkerResponse } from './rating.worker'

let worker: Worker | null = null
let ready: Promise<boolean> | null = null
let nextId = 1
const pending = new Map<number, { resolve: (r: number) => void; reject: (e: Error) => void }>()

function start(): Promise<boolean> {
  if (ready) return ready
  ready = new Promise((resolve) => {
    try {
      worker = new Worker(new URL('./rating.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
        const msg = e.data
        if (msg.type === 'ready') resolve(true)
        else if (msg.type === 'rated') {
          pending.get(msg.id)?.resolve(msg.rating)
          pending.delete(msg.id)
        } else if (msg.type === 'error') {
          if (msg.id !== undefined) {
            pending.get(msg.id)?.reject(new Error(msg.message))
            pending.delete(msg.id)
          } else resolve(false)
        }
      }
      worker.onerror = () => resolve(false)
      const init: WorkerRequest = { type: 'init', url: ghostsUrl }
      worker.postMessage(init)
    } catch {
      resolve(false)
    }
  })
  return ready
}

/** Board Rating for `board` on `turn`. Falls back to the main thread if workers are unavailable. */
export async function rateBoardAsync(model: RatingModel, board: Board, turn: number, seed: string): Promise<number> {
  const plain = JSON.parse(JSON.stringify(board)) as Board
  if (await start()) {
    const id = nextId++
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject })
      const req: WorkerRequest = { type: 'rate', id, board: plain, turn, seed }
      worker!.postMessage(req)
    })
  }
  return rateBoard(model, plain, turn, CONTENT, createRng(seed))
}
