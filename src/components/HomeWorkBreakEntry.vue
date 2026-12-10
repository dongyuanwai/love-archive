<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import { sumWorkBreaks, workBreakActions, workBreakIcon, workBreaksPath, type WorkBreakCounts } from '@/utils/work-breaks'

const props = defineProps<{ counts: WorkBreakCounts | null; compact?: boolean }>()
const total = computed(() => props.counts ? sumWorkBreaks(props.counts) : null)
const shownActions = computed(() => {
  const counts = props.counts
  if (!counts) return []
  return [...workBreakActions].sort((a, b) => counts[b.key] - counts[a.key]).slice(0, 6)
})

const openWorkBreaks = () => uni.navigateTo({ url: workBreaksPath })
</script>

<template>
  <view
    class="home-work-break"
    :class="{ 'home-work-break--compact': compact }"
    role="button"
    :aria-label="total === null ? '打开摸鱼一下' : `打开摸鱼一下，今日 ${total} 次小歇`"
    hover-class="home-work-break--pressed"
    @tap="openWorkBreaks"
  >
    <view class="home-work-break__header">
      <view class="home-work-break__art" aria-hidden="true">
        <image src="/static/icons/work-breaks/resting-fish.png" mode="aspectFit" />
      </view>
      <view class="home-work-break__copy">
        <text class="home-work-break__title">摸鱼一下</text>
        <text v-if="!compact && total === null" class="home-work-break__count">次数暂不可用</text>
      </view>
      <view v-if="!compact && total !== null" class="home-work-break__today">
        <text>今日</text>
        <text class="home-work-break__number">{{ total }}</text>
        <text>次</text>
      </view>
      <text v-if="compact && total !== null" class="home-work-break__badge">今日 {{ total }} 次</text>
      <AppIcon name="chevron" :size="compact ? 12 : 16" />
    </view>
    <view v-if="counts" class="home-work-break__activities">
      <view
        v-for="action in shownActions"
        :key="action.key"
        class="home-work-break__activity"
        :class="['home-work-break__activity--' + action.key, { 'home-work-break__activity--idle': !counts[action.key] }]"
      >
        <view class="home-work-break__tile" aria-hidden="true">
          <image :src="workBreakIcon(action.key)" mode="aspectFit" />
        </view>
        <text class="home-work-break__label">{{ action.title }}</text>
        <view class="home-work-break__metric"><text class="home-work-break__quantity">{{ counts[action.key] }}</text><text>{{ action.unit }}</text></view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.home-work-break {
  padding: 16rpx 22rpx;
  border: 1rpx solid #dbe3d4;
  border-radius: 25rpx;
  background: linear-gradient(115deg, #f4f6e9, #fffbef);
  color: #527361;
  box-sizing: border-box;
}
.home-work-break--pressed { opacity: .67; }
.home-work-break__header { display: flex; min-height: 66rpx; align-items: center; gap: 14rpx; }
.home-work-break__art {
  display: flex;
  width: 73rpx;
  height: 68rpx;
  flex: none;
  align-items: center;
  justify-content: center;
  border-radius: 20rpx;
  background: radial-gradient(ellipse, #dbe9d6 0%, #edf2e2 75%);
}
.home-work-break__art image { width: 67rpx; height: 65rpx; }
.home-work-break__copy { flex: 1; min-width: 0; }
.home-work-break__title { display: block; color: #315446; font-size: 30rpx; font-weight: 700; }
.home-work-break__count { display: block; margin-top: 4rpx; color: #4f6c5e; font-size: 23rpx; line-height: 1.24; }
.home-work-break__today { display: flex; flex: none; align-items: baseline; gap: 5rpx; font-size: 22rpx; white-space: nowrap; }
.home-work-break__number { color: #305845; font-size: 37rpx; font-weight: 750; font-variant-numeric: tabular-nums; }
.home-work-break__activities {
  display: grid;
  margin-top: 14rpx;
  padding: 14rpx 0 2rpx;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 5rpx;
  border-top: 1rpx solid #d9e1cf;
}
.home-work-break__activity { display: flex; min-width: 0; flex-direction: column; align-items: center; text-align: center; }
.home-work-break__tile {
  display: flex;
  width: 58rpx;
  height: 55rpx;
  align-items: center;
  justify-content: center;
  border-radius: 16rpx;
  background: var(--tile-color);
}
.home-work-break__activity--drink { --tile-color: #faebdf; }
.home-work-break__activity--eyes { --tile-color: #e6eff6; }
.home-work-break__activity--walk { --tile-color: #faedd7; }
.home-work-break__activity--toilet { --tile-color: #e3eee6; }
.home-work-break__activity--stretch { --tile-color: #f0e9f6; }
.home-work-break__activity--mood { --tile-color: #f8efd4; }
.home-work-break__activity--boss_noise { --tile-color: #f8e9ef; }
.home-work-break__activity--study { --tile-color: #e2efe1; }
.home-work-break__tile image { width: 49rpx; height: 48rpx; }
.home-work-break__label { margin-top: 6rpx; color: #52695d; font-size: 19rpx; line-height: 1.35; white-space: nowrap; }
.home-work-break__metric { display: flex; margin-top: 1rpx; align-items: baseline; gap: 4rpx; font-size: 18rpx; }
.home-work-break__quantity { color: #305845; font-size: 26rpx; font-weight: 740; font-variant-numeric: tabular-nums; }
.home-work-break__activity--idle .home-work-break__tile { opacity: .58; }
.home-work-break__activity--idle .home-work-break__quantity { color: #65786b; font-weight: 550; }
.home-work-break--compact { min-height: 79rpx; padding: 9rpx 17rpx; border-radius: 24rpx; }
.home-work-break--compact .home-work-break__header { min-height: 58rpx; gap: 13rpx; }
.home-work-break--compact .home-work-break__art { width: 56rpx; height: 56rpx; border-radius: 15rpx; }
.home-work-break--compact .home-work-break__art image { width: 57rpx; height: 55rpx; }
.home-work-break--compact .home-work-break__title { font-size: 25rpx; }
.home-work-break--compact .home-work-break__activities { margin-top: 8rpx; padding-top: 9rpx; }
.home-work-break--compact .home-work-break__tile { width: 50rpx; height: 46rpx; border-radius: 13rpx; }
.home-work-break--compact .home-work-break__tile image { width: 43rpx; height: 42rpx; }
.home-work-break--compact .home-work-break__label { margin-top: 3rpx; }
.home-work-break--compact .home-work-break__quantity { font-size: 24rpx; }
.home-work-break__badge { padding: 7rpx 11rpx; border-radius: 999rpx; background: #e8f0df; font-size: 21rpx; font-weight: 650; white-space: nowrap; }
</style>
