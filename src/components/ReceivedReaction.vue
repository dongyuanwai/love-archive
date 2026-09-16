<script setup lang="ts">
import AppIcon from './AppIcon.vue'
import type { MoodKind } from '@/types/domain'

defineProps<{ mood: MoodKind; partnerName: string }>()
</script>

<template>
  <view class="received" :class="{ 'received--sad': mood === 'sad' }">
    <view class="received__icon"><AppIcon :name="mood === 'happy' ? 'heart' : 'hug'" :size="26" :filled="mood === 'happy'" /></view>
    <view class="received__copy">
      <text class="received__title">{{ partnerName }}{{ mood === 'happy' ? ' 在为你开心' : ' 抱了抱你' }}</text>
      <text class="received__desc">{{ mood === 'happy' ? '这一刻的快乐，有人和你一起分享。' : '你的心情，有人在认真关心。' }}</text>
    </view>
  </view>
</template>

<style scoped lang="scss">
.received { display: flex; gap: 20rpx; align-items: center; padding: 26rpx; border: 1rpx solid #f1d9cc; border-radius: 26rpx; background: linear-gradient(115deg, #fff9f1, #fff0e8); color: #b46b51; }
.received__icon { display: flex; flex: none; width: 76rpx; height: 76rpx; align-items: center; justify-content: center; border-radius: 50%; background: #fbe1cf; }
.received__copy { flex: 1; min-width: 0; }
.received__title, .received__desc { display: block; }
.received__title { font-size: 27rpx; font-weight: 700; line-height: 1.5; overflow-wrap: anywhere; }
.received__desc { margin-top: 7rpx; color: #977b6d; font-size: 22rpx; line-height: 1.6; }
.received--sad { border-color: #dae5ed; background: linear-gradient(115deg, #f5f9fc, #eaf2f8); color: #5f7d96; }
.received--sad .received__icon { background: #dfeaf3; }
.received--sad .received__desc { color: #798e9e; }
</style>
