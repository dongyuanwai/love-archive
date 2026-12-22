<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { listDayMoods } from '@/api/moods'
import type { InsightSubject } from '@/api/insights'
import type { MoodRecord } from '@/types/domain'
import { useArchiveStore } from '@/stores/archive'
import { formatDateTime, formatRecordDate } from '@/utils/date'
import AppIcon from './AppIcon.vue'
import LoadingIndicator from './LoadingIndicator.vue'
import MoodMark from './MoodMark.vue'

const props = defineProps<{ date: string; owner: InsightSubject }>()
const emit = defineEmits<{ close: [] }>()
const store = useArchiveStore()
const records = ref<MoodRecord[]>([])
const total = ref<number | null>(null)
const loading = ref(false)
const failed = ref(false)
const pageSize = 10
let page = 1
const hasMore = ref(true)
let active = true
onUnmounted(() => { active = false })
const weekday = computed(() => '日一二三四五六'[new Date(props.date).getUTCDay()])

const loadMore = async () => {
  if (loading.value || !hasMore.value) return
  loading.value = true
  failed.value = false
  try {
    const result = await listDayMoods({
      scope: props.owner, recordDate: props.date, page, pageSize,
    }, store.user.id, () => active)
    if (!active) return
    const seen = new Set(records.value.map(item => item.id))
    records.value.push(...result.items.filter(item => !seen.has(item.id)))
    total.value = result.total
    hasMore.value = result.hasMore
    page++
  } catch (error) {
    if (!active) return
    console.warn('[情绪日历] 当天记录加载失败', error instanceof Error ? error.message : '未知错误')
    failed.value = true
  } finally {
    loading.value = false
  }
}
onMounted(loadMore)
const openRecord = (id: string) => uni.navigateTo({ url: `/pages/record/detail?id=${encodeURIComponent(id)}` })
</script>

<template>
  <view class="day-overlay">
    <view class="day-mask" @tap="emit('close')" @touchmove.stop.prevent />
    <view class="day-sheet" role="dialog" aria-label="当天心情">
      <view class="sheet-head" @touchmove.stop.prevent>
        <view>
          <view class="sheet-title">{{ formatRecordDate(date) }} · 星期{{ weekday }}</view>
          <text class="sheet-summary">{{ owner === 'mine' ? '我的心情' : 'TA 的心情' }}{{ total === null ? '' : ` · 共 ${total} 条` }}</text>
        </view>
        <view class="close" role="button" aria-label="关闭" hover-class="pressed" @tap="emit('close')">×</view>
      </view>
      <scroll-view class="day-list" scroll-y :lower-threshold="80" @scrolltolower="!failed && loadMore()">
        <view class="entries">
          <view v-for="item in records" :key="item.id" class="entry" role="button"
            hover-class="pressed" @tap="openRecord(item.id)">
            <view class="entry-head">
              <MoodMark :mood="item.mood" size="small" />
              <text class="emotion">{{ item.emotion }}</text>
              <AppIcon v-if="item.visibility === 'private'" name="lock" :size="13" color="#937e78" />
              <text class="time">{{ item.isBackfilled ? '补记' : formatDateTime(item.createdAt).split(' ')[1] }}</text>
              <AppIcon name="chevron" :size="14" color="#b9958b" />
            </view>
            <text class="excerpt">{{ item.content }}</text>
            <view v-if="item.images.length" class="photos">
              <image v-for="image in item.images" :key="image.id" class="photo" mode="aspectFill"
                :src="image.thumbnailUrl || image.url" lazy-load />
            </view>
          </view>
          <LoadingIndicator v-if="loading" text="正在翻阅这一天…" />
          <view v-else-if="failed" class="status" role="button" hover-class="pressed" @tap="loadMore">加载失败，点此重试</view>
          <view v-else-if="!records.length" class="status">这一天暂无可查看的心情</view>
          <view v-else-if="hasMore" class="status" role="button" hover-class="pressed" @tap="loadMore">查看更多</view>
        </view>
      </scroll-view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.day-overlay { position: fixed; inset: 0; z-index: 1100; }
.day-mask { position: absolute; inset: 0; background: rgba(55, 39, 34, .36); }
.day-sheet { position: absolute; bottom: 0; left: 0; right: 0; padding-bottom: env(safe-area-inset-bottom); border-radius: 40rpx 40rpx 0 0; background: #fff9f5; }
.sheet-head, .entry-head, .photos { display: flex; align-items: center; gap: 12rpx; }
.sheet-head { justify-content: space-between; padding: 34rpx 32rpx 24rpx; }
.sheet-title { color: #493734; font-size: 32rpx; font-weight: 700; }
.sheet-summary { display: block; margin-top: 8rpx; color: #97695f; font-size: 23rpx; }
.close { width: 68rpx; line-height: 68rpx; border-radius: 50%; text-align: center; font-size: 40rpx; background: #f6ebe5; color: #895e56; }
.day-list { min-height: 228rpx; max-height: 60vh; overscroll-behavior: contain; }
.entries { padding: 0 28rpx 32rpx; }
.entry { padding: 24rpx; border-radius: 26rpx; border: 1rpx solid #f3e1d8; background: #fff; }
.entry + .entry { margin-top: 18rpx; }
.pressed { opacity: .68; }
.emotion { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 27rpx; font-weight: 700; }
.time { margin-left: auto; color: #897571; font-size: 23rpx; flex: none; }
.excerpt { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; margin-top: 14rpx; color: #53423e; font-size: 27rpx; line-height: 1.65; word-break: break-all; }
.photos { margin-top: 16rpx; }
.photo { width: 144rpx; height: 144rpx; border-radius: 16rpx; background: #faf1eb; }
.status { padding: 38rpx 0; text-align: center; font-size: 25rpx; color: #9a5d52; }
</style>
