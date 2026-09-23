<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import type { HomeCover } from '@/utils/home-appearance'

const props = defineProps<{ cover: HomeCover }>()
const emit = defineEmits<{
  error: [imagePath: string]
  displayed: [mode: HomeCover['mode']]
}>()
const defaultImage = '/static/home/sunset-cover.jpg'
interface CoverLayer {
  id: number
  path: string
  mode: HomeCover['mode']
  transform: string
  visible: boolean
}
let sequence = 0
const timers = new Set<ReturnType<typeof setTimeout>>()
const image = computed(() => ({
  path: props.cover.mode === 'custom' ? props.cover.imagePath : defaultImage,
  mode: props.cover.mode,
  transform: props.cover.mode === 'custom' && !props.cover.isCropped
    ? `translate3d(${props.cover.offsetX * 100}%, ${props.cover.offsetY * 100}%, 0) scale(${props.cover.scale})`
    : '',
}))
// 首次挂载直接显示已缓存的封面，不先呈现默认图再淡入，避免本地封面也闪一下。
const layers = ref<CoverLayer[]>([{ ...image.value, id: sequence, visible: true }])

watch(image, (next) => {
  const last = layers.value[layers.value.length - 1]
  if (last?.path === next.path && last.mode === next.mode && last.transform === next.transform) return
  // 每张图片使用独立节点；新图未 load 时保留旧图，不能原地修改旧节点的 src。
  layers.value = layers.value.filter((layer) => layer.visible)
  layers.value.push({ ...next, id: ++sequence, visible: false })
}, { immediate: true })

const reveal = (id: number) => {
  const layer = layers.value.find((item) => item.id === id)
  if (!layer || layer.visible || layers.value[layers.value.length - 1]?.id !== id) return
  layer.visible = true
  emit('displayed', layer.mode)
  // 淡入完成之后才移除下面的旧图，保留正在加载的更新版本。
  const timer = setTimeout(() => {
    layers.value = layers.value.filter((item) => item.id >= id)
    timers.delete(timer)
  }, 240)
  timers.add(timer)
}

const handleError = (id: number) => {
  const layer = layers.value.find((item) => item.id === id)
  if (!layer || layers.value[layers.value.length - 1]?.id !== id) return
  // 失败只丢弃待显示的新图，旧背景保持原样。过期节点的事件不会影响当前图片。
  if (!layer.visible) layers.value = layers.value.filter((item) => item.id !== id)
  else if (layers.value.length === 1 && layer.mode === 'custom') {
    layers.value = [{ id: ++sequence, path: defaultImage, mode: 'default', transform: '', visible: true }]
    emit('displayed', 'default')
  }
  if (layer.mode === 'custom') emit('error', layer.path)
}

onUnmounted(() => {
  timers.forEach(clearTimeout)
  timers.clear()
})
</script>

<template>
  <view class="home-cover-background" aria-hidden="true">
    <view
      v-for="layer in layers"
      :key="layer.id"
      class="home-cover-layer"
      :class="{ 'home-cover-layer--visible': layer.visible, 'home-cover-layer--custom': layer.mode === 'custom' }"
    >
      <image
        class="home-cover-layer__image"
        :src="layer.path"
        :style="{ transform: layer.transform }"
        mode="aspectFill"
        @load="reveal(layer.id)"
        @error="handleError(layer.id)"
      />
      <view class="home-cover-layer__veil" />
    </view>
  </view>
</template>

<style scoped lang="scss">
.home-cover-background, .home-cover-layer, .home-cover-layer__veil { position: absolute; inset: 0; pointer-events: none; }
.home-cover-layer { opacity: 0; transition: opacity .18s ease-out; }
.home-cover-layer--visible { opacity: 1; }
.home-cover-layer__image { display: block; width: 100%; height: 100%; transform-origin: center; will-change: transform; }
.home-cover-layer__veil { background: linear-gradient(180deg, rgba(255, 245, 236, .38), rgba(255, 245, 236, .22) 42%, transparent 62%, transparent 86%, #fbf4ee 100%); }
.home-cover-layer--custom .home-cover-layer__veil { background: linear-gradient(180deg, rgba(255, 248, 244, .2), rgba(255, 248, 244, .08) 42%, transparent 72%, rgba(251, 244, 238, .82) 100%); }
@media (prefers-reduced-motion: reduce) { .home-cover-layer { transition: none; } }
</style>
