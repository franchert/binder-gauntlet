// Seeded RNG — TS port of binder-war/server/services/rng.js (FNV-1a seed hash + mulberry32).
// State is a single uint32 so runs can be saved/resumed mid-run.

export interface Rng {
  nextFloat(): number
  nextInt(maxExclusive: number): number
  pick<T>(items: readonly T[]): T | undefined
  shuffle<T>(items: readonly T[]): T[]
  chance(p: number): boolean
  /** Current internal state; pass to createRngFromState(state) to resume. */
  getState(): number
  /** Independent child stream derived from this one (consumes one draw). */
  fork(label: string): Rng
}

export function hashSeed(seed: string | number): number {
  if (typeof seed === 'number' && Number.isFinite(seed)) return seed >>> 0
  const text = String(seed)
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

export function createRng(seed: string | number): Rng {
  return createRngFromState(hashSeed(seed))
}

export function createRngFromState(initialState: number): Rng {
  let state = initialState >>> 0

  const nextFloat = (): number => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  const rng: Rng = {
    nextFloat,
    nextInt(maxExclusive) {
      const max = Math.floor(maxExclusive)
      if (!Number.isFinite(max) || max <= 0) return 0
      return Math.floor(nextFloat() * max)
    },
    pick(items) {
      if (items.length === 0) return undefined
      return items[rng.nextInt(items.length)]
    },
    shuffle(items) {
      const arr = [...items]
      for (let i = arr.length - 1; i > 0; i -= 1) {
        const j = rng.nextInt(i + 1)
        const tmp = arr[i]
        arr[i] = arr[j]
        arr[j] = tmp
      }
      return arr
    },
    chance(p) {
      return nextFloat() < p
    },
    getState() {
      return state
    },
    fork(label) {
      const base = Math.floor(nextFloat() * 4294967296) >>> 0
      return createRng(`${base}:${label}`)
    },
  }
  return rng
}
