<script setup lang="ts">
import { ref, watch } from 'vue'

defineOptions({ options: { virtualHost: true } })
const props = defineProps<{ src: string; front: boolean }>()
const status = ref<'loading' | 'ready' | 'failed'>('loading')
watch(() => props.src, () => { status.value = 'loading' })
</script>

<template>
  <view class="photo">
    <image v-if="status !== 'failed'" class="picture" :class="{ 'picture--ready': status === 'ready' }"
      mode="aspectFill" lazy-load :src="src" @load="status = 'ready'" @error="status = 'failed'" />
    <view v-if="front && status === 'loading'" class="placeholder developing" role="status">
      <view class="developing__print" aria-hidden="true" />
      <text class="developing__caption">回忆正慢慢显影…</text>
    </view>
    <view v-if="front && status === 'failed'" class="placeholder">
      <view class="retry" role="button" aria-label="照片加载失败，点按重试"
        hover-class="retry--pressed" @tap.stop="status = 'loading'">加载失败 · 重试</view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.photo { position: relative; width: 100%; height: 100%; background: #faf1e8; }
.picture { display: block; width: 100%; height: 100%; opacity: 0; transition: opacity .22s ease-out; }
.picture--ready { opacity: 1; }
.placeholder { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
.developing { flex-direction: column; gap: 16rpx; background: radial-gradient(ellipse at center, #fff9f0, #f7ebe2); }
.developing__print {
  width: 55rpx; height: 48rpx; padding: 5rpx 5rpx 10rpx; border-radius: 3rpx;
  background: #fffdf7; box-shadow: 0 2rpx 7rpx rgba(108, 75, 59, .22); transform: rotate(-7deg);
}
.developing__print::before {
  content: ''; display: block; height: 100%; border-radius: 1rpx;
  background: radial-gradient(circle at 73% 25%, #fff1c9 0 3rpx, transparent 4rpx),
    linear-gradient(151deg, #e6bca7 51%, #ad8475 52% 68%, #87695d 69%);
  animation: develop-photo 1.8s ease-in-out infinite alternate;
}
.developing__caption { color: #806456; font-size: 22rpx; letter-spacing: 1rpx; }
@keyframes develop-photo { from { opacity: .22; } to { opacity: 1; } }
.retry { padding: 14rpx 20rpx; border-radius: 24rpx; color: #8b5146; font-size: 22rpx; }
.retry--pressed { background: #f2e3d9; }
@media (prefers-reduced-motion: reduce) {
  .picture { transition: none; }
  .developing__print::before { animation: none; }
}
</style>
