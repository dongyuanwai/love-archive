<script setup lang="ts">
import AppIcon from './AppIcon.vue'
import type { MessageNotice } from '@/types/message-notice'

const props = withDefaults(defineProps<{
  notices: MessageNotice[]
  unreadCount: number
  compact?: boolean
}>(), { compact: false })
const emit = defineEmits<{ openInbox: [] }>()

const title = (item: MessageNotice) => item.kind === 'comment'
  ? `${item.partnerName} 回复了你的心情`
  : `${item.partnerName} ${item.reactionType === 'celebrate' ? '在为你开心' : '抱了抱你'}`
</script>

<template>
  <view
    v-if="unreadCount"
    class="inbox"
    :class="{ 'inbox--compact': props.compact }"
    role="button"
    aria-label="打开消息"
    hover-class="inbox--pressed"
    @tap="emit('openInbox')"
  >
    <view class="inbox__icon">
      <AppIcon name="comment" :size="23" />
      <view class="inbox__count">{{ unreadCount > 9 ? '9+' : unreadCount }}</view>
    </view>
    <swiper class="inbox__swiper" vertical autoplay circular :interval="4500" :duration="450">
      <swiper-item>
        <view class="inbox__message">
          <text class="inbox__title">消息</text>
          <text class="inbox__summary">你还有 {{ unreadCount }} 条未读消息</text>
        </view>
      </swiper-item>
      <swiper-item v-for="item in notices" :key="`${item.kind}:${item.id}`">
        <view class="inbox__message">
          <text class="inbox__title">{{ title(item) }}</text>
          <text class="inbox__summary">{{ item.kind === 'comment' ? item.messageContent : item.moodContent || '回应了你记录的这一刻' }}</text>
        </view>
      </swiper-item>
    </swiper>
    <view class="inbox__action"><text>查看</text><AppIcon name="chevron" :size="13" /></view>
  </view>
</template>

<style scoped lang="scss">
.inbox { display: flex; min-height: 108rpx; gap: 16rpx; margin-bottom: 28rpx; padding: 15rpx 19rpx; align-items: center; border: 1rpx solid #eed9d0; border-radius: 24rpx; background: linear-gradient(110deg, #fff9f3, #fbeae5); cursor: pointer; transition: opacity .18s ease; }
.inbox--pressed { opacity: .68; }
.inbox__icon { position: relative; display: flex; width: 58rpx; height: 58rpx; flex: none; align-items: center; justify-content: center; border-radius: 19rpx; background: #f8ded3; color: #b36e5c; }
.inbox__count { position: absolute; top: -11rpx; right: -11rpx; display: flex; min-width: 30rpx; height: 30rpx; padding: 0 7rpx; align-items: center; justify-content: center; border: 3rpx solid #fff8f2; border-radius: 999rpx; background: #cb7969; color: #fff; font-size: 16rpx; font-weight: 700; line-height: 1; }
.inbox__swiper { min-width: 0; height: 58rpx; flex: 1; }
.inbox__message { display: flex; overflow: hidden; width: 100%; height: 58rpx; min-width: 0; flex-direction: column; align-items: flex-start; justify-content: center; }
.inbox__title, .inbox__summary { display: block; overflow: hidden; width: 100%; max-width: 100%; text-overflow: ellipsis; white-space: nowrap; }
.inbox__title { color: #77544b; font-size: 22rpx; font-weight: 650; line-height: 27rpx; }
.inbox__summary { height: 24rpx; min-height: 24rpx; max-height: 24rpx; margin-top: 2rpx; color: #aa887e; font-size: 19rpx; font-weight: 400; line-height: 24rpx; }
.inbox__action { display: flex; min-height: 62rpx; gap: 2rpx; flex: none; align-items: center; justify-content: center; color: #ad7565; font-size: 20rpx; }
.inbox--compact { min-height: 78rpx; margin-bottom: 0; padding-top: 8rpx; padding-bottom: 8rpx; border-radius: 21rpx; background: #fff5ed; }
.inbox--compact .inbox__icon { width: 50rpx; height: 50rpx; border-radius: 17rpx; }
.inbox--compact .inbox__swiper, .inbox--compact .inbox__message { height: 50rpx; }
.inbox--compact .inbox__title { font-size: 21rpx; line-height: 24rpx; }
.inbox--compact .inbox__summary { height: 22rpx; min-height: 22rpx; max-height: 22rpx; font-size: 18rpx; line-height: 22rpx; }
@media (prefers-reduced-motion: reduce) { .inbox { transition: none; } }
</style>
