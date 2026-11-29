<script setup lang="ts">
// Card inspection bubble pinned next to the card that was tapped.
// Must be a direct child of a `position: relative` container; `anchor` is a CSS selector for the
// tapped element inside that container. The bubble is `pointer-events: none` so taps on whatever it
// covers (e.g. a board slot you want to play into) still land; only the × button is clickable.
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps<{
  anchor: string | null
  prefer?: 'above' | 'below'
  /** selector of an element (e.g. the binder) whose width the bubble stays inside when the card is above it */
  fence?: string
}>()
const emit = defineEmits<{ (e: 'close'): void }>()

const el = ref<HTMLElement | null>(null)
const pos = ref<{ left: number; top: number; arrow: number; side: 'above' | 'below' } | null>(null)
const GAP = 9 // space between card and bubble; the arrow sits in it
const MAX_W = 300

function place() {
  const pop = el.value
  const container = pop?.parentElement
  const target = props.anchor && container ? container.querySelector<HTMLElement>(props.anchor) : null
  if (!pop || !container || !target) {
    pos.value = null
    return
  }
  const c = container.getBoundingClientRect()
  const a = target.getBoundingClientRect()
  const centre = a.left + a.width / 2 - c.left
  // horizontal room: the whole container, or just the fence when the card sits over it
  let lo = 0
  let hi = c.width
  const fence = props.fence ? container.querySelector<HTMLElement>(props.fence) : null
  if (fence) {
    const f = fence.getBoundingClientRect()
    if (centre >= f.left - c.left && centre <= f.right - c.left) {
      lo = f.left - c.left
      hi = f.right - c.left
    }
  }
  pop.style.width = `${Math.min(MAX_W, hi - lo)}px` // set before measuring: width changes the height
  const w = pop.offsetWidth
  const h = pop.offsetHeight
  const roomAbove = a.top - GAP
  const roomBelow = window.innerHeight - a.bottom - GAP
  let side = props.prefer ?? 'below'
  if (side === 'above' && roomAbove < h && roomBelow > roomAbove) side = 'below'
  else if (side === 'below' && roomBelow < h && roomAbove > roomBelow) side = 'above'
  const left = Math.max(lo, Math.min(hi - w, centre - w / 2))
  const top = side === 'below' ? a.bottom - c.top + GAP : a.top - c.top - GAP - h
  // the arrow takes the colour of the card's frame (its tribe border)
  const first = pop.firstElementChild
  edge.value = first instanceof HTMLElement ? getComputedStyle(first).borderTopColor : null
  pos.value = { left, top, arrow: Math.max(14, Math.min(w - 14, centre - left)), side }
}
const edge = ref<string | null>(null)

let frame = 0
function schedule() {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(place)
}

watch(
  () => [props.anchor, props.prefer],
  () => {
    if (!props.anchor) pos.value = null
    else place()
    schedule() // once more after layout settles (cards dealt in, fonts, row reflow)
  },
  { flush: 'post' },
)

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && props.anchor) emit('close')
}

const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
onMounted(() => {
  window.addEventListener('resize', schedule)
  window.addEventListener('scroll', schedule, true) // capture: also the hand row's sideways scroll
  window.addEventListener('keydown', onKey)
})
// the bubble's own size changes with its content (different card, hint text)
watch(el, (node, old) => {
  if (old) resize?.unobserve(old)
  if (node) resize?.observe(node)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('resize', schedule)
  window.removeEventListener('scroll', schedule, true)
  window.removeEventListener('keydown', onKey)
  resize?.disconnect()
})
</script>

<template>
  <div
    v-if="anchor"
    ref="el"
    class="popover"
    :class="pos?.side"
    :style="
      pos
        ? { left: pos.left + 'px', top: pos.top + 'px', '--arrow': pos.arrow + 'px', '--edge': edge ?? 'var(--border)' }
        : { visibility: 'hidden' }
    "
    role="dialog"
    aria-label="Card details"
  >
    <slot />
    <button class="close" aria-label="Close card details" @click="emit('close')">×</button>
  </div>
</template>

<style scoped>
.popover {
  position: absolute;
  left: 0;
  top: 0;
  width: min(300px, 100%);
  z-index: 10;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
  animation: pop-in 0.12s ease-out;
}
/* the slotted card (CardDetail) is the bubble itself; it just gets a deeper shadow */
.popover > :deep(*) {
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.3);
}
.popover > :deep(.detail.gilded) {
  box-shadow: 0 0 0 2px var(--gold), 0 6px 18px rgba(0, 0, 0, 0.3);
}
.popover > :deep(.detail.diamond) {
  box-shadow: 0 0 0 2px var(--diamond), 0 6px 18px rgba(0, 0, 0, 0.3);
}
/* arrow: a rotated square on the edge facing the card, in the card frame's colour */
.popover::before {
  content: '';
  position: absolute;
  left: calc(var(--arrow, 50%) - 6px);
  width: 12px;
  height: 12px;
  background: var(--edge, var(--border));
  transform: rotate(45deg);
}
.popover.below::before {
  top: -5px;
}
.popover.above::before {
  bottom: -5px;
}
.close {
  position: absolute;
  top: -10px;
  right: -8px;
  width: 24px;
  height: 24px;
  padding: 0;
  border-radius: 50%;
  font-size: 0.95rem;
  line-height: 1;
  pointer-events: auto;
  box-shadow: var(--shadow);
}
@keyframes pop-in {
  from {
    opacity: 0;
  }
}
</style>
