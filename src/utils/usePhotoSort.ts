import { computed, ref, type Ref } from 'vue'
import { onHide, onUnload } from '@dcloudio/uni-app'

type PhotoTouch = { touches: ArrayLike<{ clientX: number; clientY: number }> }

export function usePhotoSort<T>(photos: Ref<T[]>, disabled: () => boolean) {
  const source = ref(-1)
  const target = ref(-1)
  const offset = ref(0)
  const settling = ref(false)
  const sorting = computed(() => source.value >= 0)
  let start: PhotoTouch['touches'][number] | undefined
  let step = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let ignoreTapUntil = 0

  const reset = () => {
    clearTimeout(timer)
    start = undefined
    source.value = target.value = -1
    offset.value = 0
    settling.value = false
  }
  onHide(reset)
  onUnload(reset)

  const begin = (event: PhotoTouch, index: number) => {
    if (settling.value) return
    reset()
    if (event.touches.length !== 1 || photos.value.length < 2 || disabled()) return
    const touch = event.touches[0]
    if (!touch) return
    start = touch
    step = 0
    const query = uni.createSelectorQuery()
    query.selectAll('.draft-photo').boundingClientRect()
    query.exec(([rects]) => {
      if (start === touch && rects?.length >= 2) step = rects[1].left - rects[0].left
    })
    timer = setTimeout(() => {
      if (step <= 0 || disabled() || start !== touch) return
      source.value = target.value = index
      uni.vibrateShort({ type: 'light' })
    }, 300)
  }

  const move = (event: PhotoTouch) => {
    if (!start || settling.value) return
    if (event.touches.length !== 1 || !event.touches[0]) return reset()
    const { clientX, clientY } = event.touches[0]
    const dx = clientX - start.clientX
    if (!sorting.value) {
      // 先滑动视为滚动页面，不再触发长按。
      if (Math.abs(dx) > 8 || Math.abs(clientY - start.clientY) > 8) reset()
      return
    }
    const last = photos.value.length - 1
    offset.value = Math.max(-source.value * step, Math.min(dx, (last - source.value) * step))
    target.value = source.value + Math.round(offset.value / step)
  }

  // 先用位移给照片让位，松手落稳后再一次性修改提交顺序。
  const style = (index: number) => {
    if (!sorting.value) return ''
    const from = source.value
    const to = target.value
    if (index === from) {
      const lift = settling.value ? '' : ' translateY(-10rpx) scale(1.06)'
      return `transform:translateX(${offset.value}px)${lift};`
    }
    const shift = index > from && index <= to ? -1 : index < from && index >= to ? 1 : 0
    return `transform:translateX(${shift * step}px);`
  }
  const finish = () => {
    if (settling.value) return
    if (!sorting.value) return reset()
    ignoreTapUntil = Date.now() + 300
    settling.value = true
    offset.value = (target.value - source.value) * step
    timer = setTimeout(() => {
      if (source.value !== target.value) {
        const next = photos.value.slice()
        next.splice(target.value, 0, ...next.splice(source.value, 1))
        photos.value = next
      }
      reset()
    }, 170)
  }

  return {
    sorting, source, settling, begin, move, finish, cancel: reset, style,
    canPreview: () => !sorting.value && Date.now() >= ignoreTapUntil,
  }
}
