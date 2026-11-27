<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { onHide, onLoad, onPageScroll, onReachBottom, onReady, onResize, onShow } from '@dcloudio/uni-app'
import TimelinePhotoStack from '@/components/TimelinePhotoStack.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import { listMoods } from '@/api/moods'
import type { InsightSubject } from '@/api/insights'
import type { MoodRecord } from '@/types/domain'
import { useArchiveStore } from '@/stores/archive'
import { isLocallyAuthenticated, redirectToLogin } from '@/utils/auth-navigation'
import { todayString } from '@/utils/date'

const store = useArchiveStore()
const owner = ref<InsightSubject>('mine')
const month = ref(todayString().slice(0, 7))
const records = ref<MoodRecord[]>([])
const loading = ref(false)
const error = ref('')
const hasMore = ref(true)
const pageSize = 20
let nextPage = 1
let generation = 0

// 相纸尺寸固定，只在记录或布局变化时测量；滑动时复用页面坐标。
const spreads = shallowRef<Record<string, number>>({})
let centers: { id: string; y: number }[] = []
let viewport = 0
let scrollY = 0
let measureId = 0
const updateSpreads = () => {
  if (!viewport) return
  const values: Record<string, number> = {}
  for (const center of centers) {
    const distance = Math.abs(center.y - scrollY - viewport * .39)
    if (distance < viewport * .54) values[center.id] = Math.round((1 - distance / (viewport * .54)) * 40) / 40
  }
  spreads.value = values
}
const measureStacks = async () => {
  const id = ++measureId
  await nextTick()
  viewport = uni.getWindowInfo().windowHeight
  const query = uni.createSelectorQuery()
  query.selectAll('.photo-slot').boundingClientRect()
  let measuredScroll = scrollY
  query.selectViewport().scrollOffset(offset => {
    if (!Array.isArray(offset)) measuredScroll = offset.scrollTop ?? scrollY
  })
  query.exec(([rects]) => {
    if (id !== measureId || !Array.isArray(rects)) return
    centers = rects.map(rect => ({ id: rect.id, y: rect.top + measuredScroll + rect.height / 2 }))
    updateSpreads()
  })
}
watch(() => records.value.length, measureStacks, { flush: 'post' })
onReady(measureStacks)
onResize(measureStacks)
onPageScroll(({ scrollTop }) => { scrollY = scrollTop; updateSpreads() })

const monthLabel = (value: string) => `${value.slice(0, 4)}年${Number(value.slice(5, 7))}月`
const days = computed(() => {
  const result: { date: string; monthHeading: string; items: MoodRecord[] }[] = []
  for (const record of records.value) {
    const last = result[result.length - 1]
    if (last?.date === record.recordDate) {
      last.items.push(record)
      continue
    }
    const key = record.recordDate.slice(0, 7)
    result.push({
      date: record.recordDate,
      monthHeading: last?.date.slice(0, 7) === key ? '' : monthLabel(key),
      items: [record],
    })
  }
  return result
})

const fetchPage = (page: number) => listMoods({ page, pageSize, scope: owner.value }, store.user.id)
const endsAfterMonth = (items: MoodRecord[]) =>
  (items[items.length - 1]?.recordDate.slice(0, 7) || '') > month.value
const loadMore = async () => {
  if (loading.value || !hasMore.value) return
  const version = generation
  loading.value = true
  error.value = ''
  try {
    let page = nextPage
    let batch = await fetchPage(page)
    const cutoff = month.value + '-31'
    // 接口按记录日期倒序。打开历史月份时，按页定位第一条可展示的记录。
    let end = Math.ceil(batch.pagination.total / pageSize)
    if (version === generation && nextPage === 1 && page < end && endsAfterMonth(batch.items)) {
      let start = page + 1
      while (start < end && version === generation) {
        const middle = Math.floor((start + end) / 2)
        const probe = await fetchPage(middle)
        if (endsAfterMonth(probe.items)) start = middle + 1
        else end = middle
      }
      if (version !== generation) return
      page = start
      batch = await fetchPage(page)
    }
    if (version !== generation) return
    const seen = new Set(records.value.map(item => item.id))
    records.value.push(...batch.items.filter(item => item.recordDate <= cutoff && !seen.has(item.id)))
    nextPage = page + 1
    hasMore.value = batch.items.length > 0 && page * pageSize < batch.pagination.total
  } catch (reason) {
    if (version === generation) error.value = reason instanceof Error ? reason.message : '记录加载失败'
  } finally {
    if (version === generation) loading.value = false
  }
}

onLoad(query => {
  const selected = String(query?.month || '')
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(selected) && selected <= month.value) month.value = selected
  owner.value = query?.owner === 'partner' ? 'partner' : 'mine'
})
onShow(() => {
  if (!isLocallyAuthenticated()) {
    records.value = []
    redirectToLogin('insights')
    return
  }
  if (!records.value.length) void loadMore()
})
onHide(() => {
  generation++
  loading.value = false
  if (owner.value === 'partner') {
    records.value = []
    nextPage = 1
    hasMore.value = true
  }
})
onReachBottom(() => { if (!error.value) void loadMore() })
const openRecord = (id: string) => uni.navigateTo({ url: `/pages/record/detail?id=${encodeURIComponent(id)}` })
</script>

<template>
  <view class="timeline">
    <view v-if="days.length && (days[0]?.date || '').slice(0, 7) < month" class="empty-month">
      {{ monthLabel(month) }}没有记录
    </view>
    <view v-for="day in days" :key="day.date">
      <text v-if="day.monthHeading" class="month">{{ day.monthHeading }}</text>
      <view class="day">
        <view class="date"><text class="dot" />{{ Number(day.date.slice(8)) }}日</view>
        <view v-for="item in day.items" :key="item.id" class="entry">
          <view v-if="item.images.length" :id="'photo-' + item.id" class="photo-slot">
            <TimelinePhotoStack :images="item.images" :spread="spreads['photo-' + item.id] || 0" @open="openRecord(item.id)" />
          </view>
          <view class="excerpt" role="button" hover-class="entry--pressed" @tap="openRecord(item.id)">
            <text>{{ item.content || item.emotion }}</text><text class="chevron" aria-hidden="true">›</text>
          </view>
        </view>
      </view>
    </view>
    <LoadingIndicator v-if="loading" text="正在翻阅记录…" />
    <view v-else-if="error" class="status"><text>{{ error }}</text>
      <view class="action" role="button" hover-class="entry--pressed" @tap="loadMore">重新加载</view>
    </view>
    <view v-else-if="hasMore" class="action" role="button" hover-class="entry--pressed" @tap="loadMore">查看更早的记录</view>
    <text v-else class="status">{{ days.length ? '已经翻到最早的记录' : monthLabel(month) + '及以前暂无记录' }}</text>
  </view>
</template>

<style scoped lang="scss">
.timeline {
  min-height: 100vh;
  padding: 12rpx 38rpx 80rpx;
  background: linear-gradient(180deg, #fceef1 0, #fbefe9 180rpx, #fcf7f3 600rpx);
  color: #503f3b;
}
.month { display: flex; align-items: center; gap: 20rpx; margin: 36rpx 0 26rpx; font: 44rpx/1.4 Georgia, "Songti SC", serif; }
.month::after { content: ''; height: 1rpx; flex: 1; background: #d8cebe; }
.day { position: relative; margin-left: 80rpx; padding: 0 0 24rpx 30rpx; border-left: 2rpx solid #decfc1; }
.date { position: absolute; left: -80rpx; top: 4rpx; color: #876f5d; font: 32rpx/1.4 Georgia, serif; }
.dot { position: absolute; left: 73rpx; top: 16rpx; width: 12rpx; height: 12rpx; border-radius: 50%; background: #b78c72; }
.entry + .entry { margin-top: 16rpx; }
.entry--pressed { background: #f8eae4; }
.excerpt { display: flex; align-items: center; gap: 12rpx; padding: 10rpx 0; font: 30rpx/1.6 "Songti SC", serif; }
.excerpt text:first-child { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
.chevron { margin-left: auto; color: #a99686; }
.empty-month, .status, .action { display: block; padding: 28rpx 0; color: #8b736a; font-size: 24rpx; text-align: center; }
.action { color: #99594f; }
</style>
