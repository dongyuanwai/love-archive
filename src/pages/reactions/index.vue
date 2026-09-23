<script setup lang="ts">
import { onReachBottom, onShow } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import { useMessageNoticesStore } from '@/stores/message-notices'
import type { MessageNotice } from '@/types/message-notice'
import { formatDateTime } from '@/utils/date'

const notices = useMessageNoticesStore()

onShow(() => { void notices.load(!notices.loaded) })
onReachBottom(() => { void notices.loadMore() })

const title = (item: MessageNotice) => item.kind === 'cover'
  ? `${item.partnerName} 为你们换了新封面`
  : item.kind === 'comment'
    ? `${item.partnerName} 回复了你的心情`
    : `${item.partnerName} ${item.reactionType === 'celebrate' ? '在为你开心' : '抱了抱你'}`
const description = (item: MessageNotice) => {
  if (item.kind === 'cover') return 'TA 邀请你切换到情侣特别版查看。'
  if (item.kind === 'comment') return item.messageContent
  return item.reactionType === 'celebrate'
    ? '这一刻的快乐，有人和你一起分享。'
    : '你的心情，有人在认真关心。'
}
const openMood = async (item: MessageNotice) => {
  try {
    await notices.markRead(item)
  } catch (error) {
    uni.showToast({ title: error instanceof Error ? error.message : '消息状态更新失败', icon: 'none' })
  }
  if (item.kind === 'cover') {
    uni.switchTab({ url: '/pages/index/index' })
    return
  }
  if (item.recordId) uni.navigateTo({ url: `/pages/record/detail?id=${encodeURIComponent(item.recordId)}` })
}

const markAllRead = async () => {
  try {
    await notices.markAllRead()
  } catch (error) {
    uni.showToast({ title: error instanceof Error ? error.message : '消息状态更新失败', icon: 'none' })
  }
}
</script>

<template>
  <view class="page-shell reactions-page">
    <view class="reactions-hero">
      <text class="eyebrow">OUR MESSAGES</text>
      <view class="reactions-hero__heading">
        <view>
          <text class="reactions-title">消息</text>
          <text class="reactions-subtitle">每一次回应，都值得被好好看见。</text>
        </view>
        <view v-if="notices.unreadCount" class="unread-count">{{ notices.unreadCount }} 条未读</view>
      </view>
    </view>

    <view v-if="notices.unreadCount" class="read-all" role="button" hover-class="pressed" @tap="markAllRead">
      <AppIcon name="check" :size="15" />
      <text>全部标为已读</text>
    </view>

    <view v-if="notices.items.length" class="reaction-list">
      <view
        v-for="item in notices.items"
        :key="`${item.kind}:${item.id}`"
        class="reaction-item card"
        :class="[
          { 'reaction-item--read': item.isRead, 'reaction-item--comment': item.kind === 'comment', 'reaction-item--cover': item.kind === 'cover' },
          item.mood ? `reaction-item--${item.mood}` : '',
        ]"
        role="button"
        hover-class="pressed"
        @tap="openMood(item)"
      >
        <view class="reaction-item__top">
          <view class="reaction-item__icon">
            <AppIcon
              :name="item.kind === 'cover' ? 'notification' : item.kind === 'comment' ? 'comment' : item.mood === 'happy' ? 'heart' : 'hug'"
              :size="24"
              :filled="item.kind === 'reaction' && item.mood === 'happy'"
            />
          </view>
          <view class="reaction-item__heading">
            <view class="reaction-item__title-row">
              <text class="reaction-item__title">{{ title(item) }}</text>
              <view v-if="!item.isRead" class="unread-dot" />
            </view>
            <text class="reaction-item__description">{{ description(item) }}</text>
          </view>
        </view>

        <view class="reaction-item__quote">
          <text class="reaction-item__quote-label">{{ item.kind === 'cover' ? 'TA 分享的新封面' : '你记录的这一刻' }}</text>
          <text class="reaction-item__excerpt">{{ item.kind === 'cover' ? '切换到情侣特别版后即可查看，你的首页不会被自动切换。' : item.moodContent || '这一刻的心情' }}</text>
        </view>

        <view class="reaction-item__footer">
          <text class="reaction-item__date">{{ formatDateTime(item.createdAt) }}</text>
          <view class="reaction-item__detail">
            <text>{{ item.kind === 'cover' ? '去首页' : '查看详情' }}</text>
            <AppIcon name="chevron" :size="13" />
          </view>
        </view>
      </view>
    </view>

    <view v-else-if="notices.loading" class="empty-reactions card">
      <LoadingIndicator text="正在打开消息…" compact />
    </view>

    <view v-else-if="notices.error" class="empty-reactions card">
      <view class="empty-reactions__icon"><AppIcon name="comment" :size="28" /></view>
      <text class="empty-reactions__title">消息暂时没有打开</text>
      <text class="empty-reactions__description">{{ notices.error }}</text>
      <view class="retry-action" role="button" hover-class="pressed" @tap="notices.load(true)">重新加载</view>
    </view>

    <view v-else class="empty-reactions card">
      <view class="empty-reactions__icon"><AppIcon name="comment" :size="28" /></view>
      <text class="empty-reactions__title">还没有消息</text>
      <text class="empty-reactions__description">TA 的回复、抱抱和“为你开心”，都会出现在这里。</text>
    </view>

    <LoadingIndicator v-if="notices.loadingMore" text="正在加载更多消息…" compact />
  </view>
</template>

<style scoped lang="scss">
.reactions-page { padding-top: 28rpx; padding-bottom: calc(80rpx + env(safe-area-inset-bottom)); }
.reactions-hero { padding: 5rpx 2rpx 20rpx; }
.reactions-hero__heading { display: flex; gap: 20rpx; margin-top: 14rpx; align-items: flex-end; justify-content: space-between; }
.reactions-title, .reactions-subtitle { display: block; }
.reactions-title { color: #493935; font-size: 42rpx; font-weight: 750; line-height: 1.4; }
.reactions-subtitle { margin-top: 9rpx; color: #917d76; font-size: 22rpx; line-height: 1.6; }
.unread-count { flex: none; margin-bottom: 5rpx; padding: 8rpx 15rpx; border-radius: 999rpx; background: #f9e3dc; color: #a66457; font-size: 19rpx; }
.read-all { display: flex; width: fit-content; min-height: 62rpx; gap: 6rpx; margin: 4rpx 0 12rpx auto; padding: 0 10rpx; align-items: center; justify-content: center; color: #a2685b; font-size: 21rpx; }
.reaction-list { display: grid; gap: 18rpx; }
.reaction-item { position: relative; display: block; overflow: hidden; padding: 24rpx 22rpx 20rpx; border-color: #edddd5; cursor: pointer; transition: opacity .18s ease, background-color .18s ease; }
.reaction-item__top { display: flex; min-width: 0; gap: 16rpx; align-items: center; }
.reaction-item__icon { display: flex; width: 62rpx; height: 62rpx; flex: none; align-items: center; justify-content: center; border-radius: 20rpx; background: #fce6d7; color: #b8725a; }
.reaction-item--sad .reaction-item__icon { background: #e4edf4; color: #6d8ba3; }
.reaction-item--comment .reaction-item__icon { background: #f5e3df; color: #aa675b; }
.reaction-item--cover .reaction-item__icon { background: #f9e8df; color: #b66f5e; }
.reaction-item__heading { min-width: 0; flex: 1; }
.reaction-item__title-row { display: flex; min-width: 0; gap: 9rpx; align-items: center; }
.reaction-item__title { overflow: hidden; color: #694b43; font-size: 26rpx; font-weight: 700; line-height: 36rpx; text-overflow: ellipsis; white-space: nowrap; }
.unread-dot { width: 13rpx; height: 13rpx; flex: none; border-radius: 50%; background: #d27768; }
.reaction-item__description, .reaction-item__quote-label, .reaction-item__excerpt, .reaction-item__date { display: block; }
.reaction-item__description { overflow: hidden; margin-top: 2rpx; color: #917b72; font-size: 19rpx; line-height: 28rpx; text-overflow: ellipsis; white-space: nowrap; }
.reaction-item__quote { margin-top: 19rpx; padding: 16rpx 18rpx 17rpx; border-left: 5rpx solid #e9a58d; border-radius: 5rpx 15rpx 15rpx 5rpx; background: #fff6f0; }
.reaction-item--sad .reaction-item__quote { border-left-color: #92adc2; background: #f1f6f9; }
.reaction-item--cover .reaction-item__quote { border-left-color: #d58b78; background: #fff4ee; }
.reaction-item__quote-label { margin-bottom: 5rpx; color: #b18475; font-size: 18rpx; line-height: 25rpx; }
.reaction-item--sad .reaction-item__quote-label { color: #7d95a8; }
.reaction-item__excerpt { display: -webkit-box; overflow: hidden; color: #694f47; font-size: 22rpx; line-height: 33rpx; overflow-wrap: anywhere; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.reaction-item--sad .reaction-item__excerpt { color: #526b7e; }
.reaction-item__footer { display: flex; min-height: 49rpx; margin-top: 11rpx; align-items: center; justify-content: space-between; }
.reaction-item__date { color: #aa9891; font-size: 18rpx; line-height: 26rpx; }
.reaction-item__detail { display: flex; min-height: 49rpx; gap: 3rpx; align-items: center; justify-content: center; color: #a87668; font-size: 19rpx; }
.reaction-item--sad .reaction-item__detail { color: #718ca1; }
.reaction-item--read { background: rgba(255, 255, 255, .78); }
.empty-reactions { margin-top: 30rpx; padding: 66rpx 36rpx; text-align: center; }
.empty-reactions__icon { display: flex; width: 82rpx; height: 82rpx; margin: 0 auto; align-items: center; justify-content: center; border-radius: 27rpx; background: #f9e7df; color: #b37463; }
.empty-reactions__title, .empty-reactions__description { display: block; }
.empty-reactions__title { margin-top: 21rpx; color: #58433d; font-size: 29rpx; font-weight: 700; }
.empty-reactions__description { max-width: 500rpx; margin: 10rpx auto 0; color: #93817a; font-size: 22rpx; line-height: 1.7; }
.retry-action { display: flex; width: fit-content; min-height: 64rpx; margin: 20rpx auto 0; padding: 0 24rpx; align-items: center; justify-content: center; color: #a45e53; font-size: 22rpx; }
.pressed { opacity: .65; }
@media (prefers-reduced-motion: reduce) { .reaction-item { transition: none; } }
</style>
