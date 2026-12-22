<script setup lang="ts">
import { ref } from 'vue'
import { onLoad, onReachBottom } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import FeedbackHistory from '@/components/FeedbackHistory.vue'
import { ApiError } from '@/api/request'
import { getSuggestionList } from '@/api/suggestions'
import type { ReplyVersion, SuggestionListItem } from '@/api/suggestions'
import { useAppShare } from '@/utils/share'

useAppShare()

const items = ref<SuggestionListItem[]>([])
const replyOpen = ref(false)
const failed = ref(false)
const updateReply = (reply: ReplyVersion & { reply: string }) => {
  const item = items.value.find(row => row.id === reply.id)
  if (item) Object.assign(item, reply)
}
const nextCursor = ref<string | null>(null)
const loading = ref(false)
const loadingMore = ref(false)

const handleLoadError = (error: unknown) => {
  if (error instanceof ApiError && error.statusCode === 403) {
    uni.showToast({ title: '你没有查看权限', icon: 'none' })
    setTimeout(() => uni.navigateBack(), 800)
    return
  }
  uni.showToast({
    title: error instanceof Error ? error.message : '反馈列表加载失败',
    icon: 'none',
  })
}

const load = async (reset = false) => {
  if (loading.value || loadingMore.value) return
  if (!reset && !nextCursor.value) return

  failed.value = false
  if (reset) loading.value = true
  else loadingMore.value = true
  try {
    const result = await getSuggestionList({
      cursor: reset ? undefined : nextCursor.value || undefined,
      limit: 20,
    })
    items.value = reset ? result.items : [...items.value, ...result.items]
    nextCursor.value = result.nextCursor
  } catch (error) {
    failed.value = true
    handleLoadError(error)
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

onLoad(() => load(true))
onReachBottom(() => load(false))
</script>

<template>
  <page-meta :page-style="replyOpen ? 'overflow: hidden;' : ''" />
  <view class="page-shell feedback-list-page">
    <view v-if="loading && !items.length" class="feedback-list" aria-label="正在加载反馈列表">
      <view v-for="index in 3" :key="index" class="feedback-card card feedback-skeleton">
        <view class="skeleton-row"><view class="skeleton-block skeleton-avatar" /><view class="skeleton-copy"><view class="skeleton-block skeleton-line skeleton-line--name" /><view class="skeleton-block skeleton-line skeleton-line--time" /></view><view class="skeleton-block skeleton-tag" /></view>
        <view class="skeleton-block skeleton-line skeleton-line--content" />
        <view class="skeleton-block skeleton-line skeleton-line--content-short" />
      </view>
    </view>

    <view v-else-if="items.length" class="feedback-list">
      <FeedbackHistory :notes="items" admin @editor-change="replyOpen = $event" @replied="updateReply" />
      <view class="list-footer">
        <text v-if="loadingMore">正在加载更多…</text>
        <text v-else-if="failed" @tap="load()">加载失败，点此重试</text>
        <text v-else-if="!nextCursor">已经看完全部内容</text>
      </view>
    </view>

    <view v-else-if="failed" class="list-footer" role="button" @tap="load(true)">加载失败，点此重试</view>
    <view v-else class="empty-card card">
      <view class="empty-card__icon"><AppIcon name="feedback" :size="27" /></view>
      <text class="empty-card__title">还没有反馈</text>
      <text class="empty-card__desc">用户提交后，会按时间从新到旧显示在这里。</text>
    </view>
  </view>
</template>

<style scoped lang="scss">
.feedback-list-page { padding-bottom: calc(48rpx + env(safe-area-inset-bottom)); }
.feedback-list { display: flex; gap: 20rpx; flex-direction: column; }
.feedback-card { padding: 26rpx; }
.list-footer { display: flex; min-height: 72rpx; align-items: center; justify-content: center; color: #9a8b87; font-size: 20rpx; }
.empty-card { display: flex; min-height: 330rpx; padding: 40rpx; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
.empty-card__icon { display: flex; width: 82rpx; height: 82rpx; align-items: center; justify-content: center; border-radius: 28rpx; background: #ffeadf; color: #9a594e; }
.empty-card__title,.empty-card__desc { display: block; }
.empty-card__title { margin-top: 22rpx; color: #504441; font-size: 28rpx; font-weight: 700; }
.empty-card__desc { max-width: 460rpx; margin-top: 10rpx; color: #948580; font-size: 21rpx; line-height: 1.65; }
.feedback-skeleton { pointer-events: none; }
.skeleton-row { display: flex; align-items: center; }
.skeleton-block { overflow: hidden; background: linear-gradient(100deg,#f3e6e4 20%,#fbeeed 42%,#f3e6e4 64%); background-size: 220% 100%; animation: skeleton-shimmer 1.35s ease-in-out infinite; }
.skeleton-avatar { width: 66rpx; height: 66rpx; flex: none; border-radius: 22rpx; }
.skeleton-copy { flex: 1; margin-left: 16rpx; }
.skeleton-line { border-radius: 999rpx; }
.skeleton-line--name { width: 160rpx; height: 24rpx; }
.skeleton-line--time { width: 120rpx; height: 18rpx; margin-top: 8rpx; }
.skeleton-tag { width: 90rpx; height: 46rpx; border-radius: 999rpx; }
.skeleton-line--content { width: 100%; height: 22rpx; margin-top: 28rpx; }
.skeleton-line--content-short { width: 72%; height: 22rpx; margin-top: 14rpx; }
@keyframes skeleton-shimmer { to { background-position: -220% 0; } }
@media (prefers-reduced-motion: reduce) { .skeleton-block { animation: none; } }
</style>
