import type { Board, ContentIndex } from '@bg/engine'

/** One-line board summary: rows front|mid|back, "Name a/h" with ★ for Gilded, ◆ for Diamond. */
export function boardLine(board: Board, content: ContentIndex): string {
  const rows: string[] = []
  for (let r = 0; r < 3; r += 1) {
    const cells = [0, 1, 2].map((l) => {
      const u = board[r * 3 + l]
      if (!u) return '·'
      const name = content.cards[u.cardId].name.split(' ').map((w) => w.slice(0, 5)).join(' ')
      return `${u.diamond ? '◆' : u.gilded ? '★' : ''}${name} ${u.attack}/${u.health}`
    })
    rows.push(cells.join(', '))
  }
  return rows.join('  ‖  ')
}
