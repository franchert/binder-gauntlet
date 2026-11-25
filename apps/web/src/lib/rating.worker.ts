// Rates boards off the main thread (~300 simulated fights each).

import { CONTENT } from '@bg/content'
import { createRng, decodeBundle, rateBoard, type Board, type GhostBundle, type RatingModel } from '@bg/engine'

export type WorkerRequest =
  | { type: 'init'; url: string }
  | { type: 'rate'; id: number; board: Board; turn: number; seed: string }

export type WorkerResponse =
  | { type: 'ready' }
  | { type: 'rated'; id: number; rating: number }
  | { type: 'error'; id?: number; message: string }

let model: RatingModel | null = null
const post = (msg: WorkerResponse) => (self as unknown as Worker).postMessage(msg)

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data
  try {
    if (msg.type === 'init') {
      const bundle = (await (await fetch(msg.url)).json()) as GhostBundle
      model = decodeBundle(bundle).model
      post({ type: 'ready' })
    } else if (msg.type === 'rate') {
      if (!model) throw new Error('Rating model not loaded')
      const rating = rateBoard(model, msg.board, msg.turn, CONTENT, createRng(msg.seed))
      post({ type: 'rated', id: msg.id, rating })
    }
  } catch (err) {
    post({ type: 'error', id: msg.type === 'rate' ? msg.id : undefined, message: String(err) })
  }
}
