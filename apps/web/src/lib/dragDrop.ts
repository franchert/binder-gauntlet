// Pointer-based drag and drop (works for mouse and touch, unlike HTML5 DnD on phones).
// - Mouse: a drag starts once the pointer moves a few pixels.
// - Touch: a drag starts after a short press-and-hold, so a quick swipe still scrolls the page;
//   once dragging, touchmove is cancelled so the page doesn't scroll under the finger.
// Drop targets are found with elementFromPoint: any element with data-cell="n" (a board cell) or
// data-zone="name" (e.g. "shop", "hand"). Taps still work: a press that never became a drag is
// left alone, and the click that follows a drop is swallowed via `clickBlocked()`.

import { onBeforeUnmount, ref, type Ref } from 'vue'

export interface DropTarget {
  cell: number | null
  zone: string | null
}

const MOUSE_SLOP = 5
const TOUCH_SLOP = 10
const HOLD_MS = 200

export function useDragDrop<S>(onDrop: (src: S, target: DropTarget) => void) {
  const drag = ref(null) as Ref<{ src: S; x: number; y: number } | null>
  const target = ref<DropTarget>({ cell: null, zone: null })
  let pending: { src: S; x0: number; y0: number; x: number; y: number; touch: boolean; timer: number } | null = null
  let clickBlockedUntil = 0

  const blockTouchScroll = (e: TouchEvent) => e.preventDefault()
  const blockMenu = (e: Event) => {
    if (pending || drag.value) e.preventDefault()
  }

  function hitTest(x: number, y: number) {
    const el = document.elementFromPoint(x, y) as HTMLElement | null
    const cellEl = el?.closest<HTMLElement>('[data-cell]')
    const zoneEl = el?.closest<HTMLElement>('[data-zone]')
    target.value = { cell: cellEl ? Number(cellEl.dataset.cell) : null, zone: zoneEl?.dataset.zone ?? null }
  }

  function begin() {
    if (!pending) return
    drag.value = { src: pending.src, x: pending.x, y: pending.y }
    hitTest(pending.x, pending.y)
    document.addEventListener('touchmove', blockTouchScroll, { passive: false })
    if (pending.touch) navigator.vibrate?.(8)
  }

  function cleanup() {
    if (pending) clearTimeout(pending.timer)
    pending = null
    drag.value = null
    target.value = { cell: null, zone: null }
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
    window.removeEventListener('contextmenu', blockMenu)
    document.removeEventListener('touchmove', blockTouchScroll)
  }

  function onMove(e: PointerEvent) {
    if (!pending) return
    pending.x = e.clientX
    pending.y = e.clientY
    if (!drag.value) {
      const moved = Math.hypot(e.clientX - pending.x0, e.clientY - pending.y0)
      if (pending.touch) {
        if (moved > TOUCH_SLOP) cleanup() // a swipe: let the page scroll
        return
      }
      if (moved < MOUSE_SLOP) return
      begin()
    }
    drag.value!.x = e.clientX
    drag.value!.y = e.clientY
    hitTest(e.clientX, e.clientY)
  }

  function onUp(e: PointerEvent) {
    if (drag.value) {
      hitTest(e.clientX, e.clientY)
      const src = drag.value.src
      const t = { ...target.value }
      clickBlockedUntil = performance.now() + 350
      cleanup()
      onDrop(src, t)
      return
    }
    cleanup()
  }

  function onCancel() {
    cleanup()
  }

  /** Call from a pointerdown handler on a draggable element. */
  function start(src: S, e: PointerEvent) {
    if (e.button !== 0 || pending || drag.value) return
    const touch = e.pointerType !== 'mouse'
    pending = { src, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, touch, timer: 0 }
    if (touch) pending.timer = window.setTimeout(begin, HOLD_MS)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('contextmenu', blockMenu)
  }

  /** True right after a drop, so the click event that follows it can be ignored. */
  const clickBlocked = () => performance.now() < clickBlockedUntil

  onBeforeUnmount(cleanup)
  return { drag, target, start, clickBlocked }
}
