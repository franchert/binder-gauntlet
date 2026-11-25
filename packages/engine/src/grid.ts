// 3x3 grid geometry helpers. index = row * 3 + lane; row 0 is the front.

export const ROWS = 3
export const LANES = 3
export const CELLS = 9

export const rowOf = (cell: number): number => Math.floor(cell / LANES)
export const laneOf = (cell: number): number => cell % LANES
export const cellAt = (row: number, lane: number): number => row * LANES + lane

export function emptyBoard<T>(): (T | null)[] {
  return Array.from({ length: CELLS }, () => null)
}

/** Orthogonal neighbours of a cell. */
export function adjacentCells(cell: number): number[] {
  const r = rowOf(cell)
  const l = laneOf(cell)
  const out: number[] = []
  if (r > 0) out.push(cellAt(r - 1, l))
  if (r < ROWS - 1) out.push(cellAt(r + 1, l))
  if (l > 0) out.push(cellAt(r, l - 1))
  if (l < LANES - 1) out.push(cellAt(r, l + 1))
  return out
}

/**
 * Where a summoned unit lands: the origin if free, else behind it in the same lane,
 * else the nearest free cell (lane distance first, then front rows first). null if full.
 */
export function findFreeCell(isFree: (cell: number) => boolean, origin: number): number | null {
  if (isFree(origin)) return origin
  const lane = laneOf(origin)
  for (let row = rowOf(origin) + 1; row < ROWS; row += 1) {
    if (isFree(cellAt(row, lane))) return cellAt(row, lane)
  }
  const free = [...Array(CELLS).keys()].filter(isFree)
  if (free.length === 0) return null
  const dist = (c: number) => Math.abs(laneOf(c) - lane) * 2 + rowOf(c)
  return free.sort((a, b) => dist(a) - dist(b) || a - b)[0]
}

/** Lanes grouped by distance from `lane`: [[lane], [lane-1, lane+1], ...] (out-of-range removed). */
export function laneDistanceGroups(lane: number): number[][] {
  const groups: number[][] = []
  for (let d = 0; d < LANES; d += 1) {
    const g = d === 0 ? [lane] : [lane - d, lane + d]
    const valid = g.filter((x) => x >= 0 && x < LANES)
    if (valid.length) groups.push(valid)
  }
  return groups
}
