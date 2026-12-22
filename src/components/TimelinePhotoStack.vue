<script setup lang="ts">
import { computed, ref } from 'vue'
import TimelinePhoto from './TimelinePhoto.vue'
import type { MoodImage } from '@/types/domain'

const props = defineProps<{ images: MoodImage[]; spread: number; compact?: boolean }>()
const emit = defineEmits<{ open: [] }>()
const index = ref(0)
const layers = computed(() => {
  const result = []
  const count = props.images.length
  for (let depth = 0; depth < Math.min(3, count); depth++) {
    const image = props.images[(index.value + depth) % count]
    if (!image) continue
    const side = depth === 1 ? -1 : 1
    const fan = props.compact ? props.spread * .65 : props.spread
    const angle = depth ? side * (3 + fan * (depth === 1 ? 12 : 10)) : -1.8 + props.spread * 1.6
    const x = depth ? side * (2 + fan * 24) : 0
    const y = depth ? -4 - props.spread * 8 : 0
    // 原生相纸节点按层固定，翻看时直接更新各层图片，避免重排后复用旧图。
    result.push({ depth, image, style: { zIndex: 3 - depth, transform: `translate(${x}rpx, ${y}rpx) rotate(${angle}deg)` } })
  }
  return result
})
const flip = () => {
  if (props.images.length === 1) emit('open')
  else index.value = (index.value + 1) % props.images.length
}
</script>

<template>
  <view class="album" :class="{ 'album--compact': compact }" role="button" :aria-label="images.length > 1 ? '翻看下一张照片' : '查看记录'" @tap="flip">
    <view class="stack">
      <view v-for="layer in layers" :key="layer.depth" class="print" :style="layer.style">
        <TimelinePhoto :src="layer.image.thumbnailUrl || layer.image.url" :front="layer.depth === 0" />
      </view>
    </view>
    <text v-if="images.length > 1" class="counter">{{ index + 1 }} / {{ images.length }} · 点按翻看</text>
  </view>
</template>

<style scoped lang="scss">
.album { padding: 28rpx 0 10rpx; }
.stack { position: relative; width: 72%; max-width: 388rpx; margin: 0 auto; }
.stack::before { content: ''; display: block; padding-top: 68%; }
.print { position: absolute; inset: 0; padding: 8rpx 8rpx 22rpx; border: 1rpx solid #dacfc3; border-radius: 4rpx; background: #fffdf7; box-shadow: 0 4rpx 10rpx rgba(70, 54, 40, .14); transform-origin: 50% 93%; transition: transform .16s ease-out; }
.counter { display: block; margin-top: 24rpx; color: #877364; text-align: center; font-size: 20rpx; }
.album--compact .stack { width: 76%; }
.album--compact .stack::before { padding-top: 81%; }
.album--compact .print { padding: 6rpx 6rpx 15rpx; }
.album--compact .counter { margin-top: 15rpx; }
@media (prefers-reduced-motion: reduce) { .print { transform: none !important; transition: none; } .print:nth-child(2) { transform: rotate(-5deg) !important; } .print:nth-child(3) { transform: rotate(5deg) !important; } }
</style>
