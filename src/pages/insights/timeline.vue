<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { onHide, onLoad, onPageScroll, onReachBottom, onReady, onResize, onShow } from '@dcloudio/uni-app'
import TimelinePhotoStack from '@/components/TimelinePhotoStack.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import SegmentControl from '@/components/SegmentControl.vue'
import AppIcon from '@/components/AppIcon.vue'
import MoodMark from '@/components/MoodMark.vue'
import { listMoods, type MoodListScope } from '@/api/moods'
import { getCurrentRelationship } from '@/api/relationships'
import type { MoodRecord } from '@/types/domain'
import { useArchiveStore } from '@/stores/archive'
import { isLocallyAuthenticated, redirectToLogin } from '@/utils/auth-navigation'
import { formatDateTime, todayString } from '@/utils/date'

const store = useArchiveStore()
const scopeOptions = [
  { label: '我们的', value: 'all' },
  { label: '我的', value: 'mine' },
  { label: 'TA 的', value: 'partner' },
]
const selectedScope = ref<MoodListScope>('all')
const relationshipReady = ref(false)
const paired = computed(() => relationshipReady.value && !!store.activeRelationship)
const scope = computed(() => paired.value ? selectedScope.value : 'mine')
const together = computed(() => scope.value === 'all')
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
  const result: { date: string; monthHeading: string; weekday: string; both: boolean; items: MoodRecord[] }[] = []
  for (const record of records.value) {
    const last = result[result.length - 1]
    if (last?.date === record.recordDate) {
      if (last.items[0]?.authorId !== record.authorId) last.both = true
      last.items.push(record)
      continue
    }
    const key = record.recordDate.slice(0, 7)
    result.push({
      date: record.recordDate,
      weekday: '日一二三四五六'.charAt(new Date(record.recordDate).getUTCDay()),
      both: false,
      monthHeading: last?.date.slice(0, 7) === key ? '' : monthLabel(key),
      items: [record],
    })
  }
  return result
})

const resetList = () => {
  generation++
  measureId++
  centers = []
  spreads.value = {}
  records.value = []
  nextPage = 1
  loading.value = false
  error.value = ''
  hasMore.value = true
}

const updateTitle = () => uni.setNavigationBarTitle({ title: paired.value ? '我们的时光轴' : '时光轴' })

const fetchPage = (page: number) => listMoods({ page, pageSize, scope: scope.value }, store.user.id)
const endsAfterMonth = (items: MoodRecord[]) =>
  (items[items.length - 1]?.recordDate.slice(0, 7) || '') > month.value
const loadMore = async () => {
  if (!relationshipReady.value || loading.value || !hasMore.value) return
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
    records.value.push(...batch.items.filter(item => {
      if (item.recordDate > cutoff || seen.has(item.id)) return false
      if (item.authorId === 'me') return scope.value !== 'partner'
      return scope.value !== 'mine' && item.visibility === 'partner' &&
        !!store.activeRelationship && item.relationshipId === store.activeRelationship.id
    }))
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
})

const selectScope = (value: string) => {
  if (!paired.value || value === scope.value || (value !== 'mine' && value !== 'all' && value !== 'partner')) return
  selectedScope.value = value
  resetList()
  uni.pageScrollTo({ scrollTop: 0, duration: 0 })
  void loadMore()
}

const loadTimeline = async () => {
  if (!isLocallyAuthenticated()) {
    resetList()
    redirectToLogin('insights')
    return
  }
  const version = ++generation
  loading.value = true
  error.value = ''
  try {
    const current = await getCurrentRelationship()
    if (version !== generation) return
    store.setCurrentRelationship(current)
    relationshipReady.value = true
    if (together.value && records.value.length) resetList()
    updateTitle()
  } catch (reason) {
    if (version === generation) error.value = reason instanceof Error ? reason.message : '暂时无法读取绑定状态'
    return
  } finally {
    if (version === generation) loading.value = false
  }
  if (!records.value.length) void loadMore()
}
onShow(loadTimeline)
onHide(() => {
  if (scope.value !== 'mine') resetList()
  else {
    generation++
    loading.value = false
  }
  relationshipReady.value = false
})
watch(() => store.activeRelationship?.id, () => {
  if (!relationshipReady.value) return
  resetList()
  selectedScope.value = 'all'
  updateTitle()
  void loadMore()
}, { flush: 'sync' })
watch(() => store.user.id, () => {
  relationshipReady.value = false
  resetList()
})
onReachBottom(() => { if (!error.value) void loadMore() })
const openRecord = (id: string) => uni.navigateTo({ url: `/pages/record/detail?id=${encodeURIComponent(id)}` })
</script>

<template>
  <view class="timeline" :class="{ 'timeline--together': together }">
    <view v-if="paired" class="filters">
      <SegmentControl :options="scopeOptions" :model-value="scope" @update:model-value="selectScope" />
    </view>
    <view v-if="days.length && (days[0]?.date || '').slice(0, 7) < month" class="empty-month">
      {{ monthLabel(month) }}没有记录
    </view>
    <view v-for="day in days" :key="day.date">
      <text v-if="day.monthHeading" class="month">{{ day.monthHeading }}</text>
      <view class="day">
        <view v-if="together" class="shared-date">
          <view class="date-label" :class="{ 'date-label--both': day.both }">
            <text>{{ Number(day.date.slice(8)) }}日</text>
            <AppIcon v-if="day.both" name="heart" filled :size="14" color="#bf6557" />
            <text class="weekday">星期{{ day.weekday }}</text>
          </view>
          <text v-if="day.both" class="shared-note">这一天，我们都留下了回忆。</text>
        </view>
        <view v-else class="date"><text class="dot" />{{ Number(day.date.slice(8)) }}日</view>
        <view v-for="item in day.items" :key="item.id" class="entry"
          :class="[`entry--${item.authorId}`, { 'entry--photo': item.images.length }]">
          <view v-if="together" class="byline" role="button" hover-class="entry--pressed" @tap="openRecord(item.id)">
            <view class="avatar">
              <image v-if="item.authorAvatarUrl" class="portrait" :src="item.authorAvatarUrl" mode="aspectFill" lazy-load />
              <text v-else>{{ item.authorId === 'me' ? '我' : 'TA' }}</text>
            </view>
            <view class="identity">
              <view class="name-row">
                <text class="name">{{ item.authorName || (item.authorId === 'me' ? '我' : 'TA') }}</text>
                <AppIcon v-if="item.visibility === 'private'" name="lock" :size="12" color="#876f65" />
              </view>
              <view class="mood-row">
                <MoodMark :mood="item.mood" size="tiny" />
                <text class="emotion">{{ item.emotion }}</text>
                <text class="time">{{ item.isBackfilled ? '补记' : formatDateTime(item.createdAt).split(' ')[1] }}</text>
              </view>
            </view>
          </view>
          <view v-if="item.images.length" :id="'photo-' + item.id" class="photo-slot">
            <TimelinePhotoStack :images="item.images" :compact="together" :spread="spreads['photo-' + item.id] || 0" @open="openRecord(item.id)" />
          </view>
          <view class="excerpt" role="button" hover-class="entry--pressed" @tap="openRecord(item.id)">
            <text>{{ item.content || item.emotion }}</text><text class="chevron" aria-hidden="true">›</text>
          </view>
        </view>
      </view>
    </view>
    <LoadingIndicator v-if="loading" text="正在翻阅记录…" />
    <view v-else-if="error" class="status"><text>{{ error }}</text>
      <view class="action" role="button" hover-class="entry--pressed" @tap="relationshipReady ? loadMore() : loadTimeline()">重新加载</view>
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
.filters { position: sticky; z-index: 8; top: 0; padding: 10rpx 0 16rpx; background: linear-gradient(#fceef1 78%, transparent); }
.timeline--together {
  padding-inline: 28rpx;
  .month { margin: 26rpx 0; font-size: 38rpx; }
  .month::before { content: ''; height: 1rpx; flex: 1; background: #d8cebe; }
  .day { margin: 0; padding: 0 0 36rpx; border: 0; }
  .day::before { content: ''; position: absolute; top: 0; bottom: 0; left: calc(50% - 1rpx); width: 2rpx; background: #e3cec5; }
  .entry { position: relative; width: calc(50% - 25rpx); }
  .entry + .entry { margin-top: 30rpx; }
  .entry--partner { margin-left: auto; }
  .entry--me + .entry--partner, .entry--partner + .entry--me { margin-top: -32rpx; }
  .entry--me.entry--photo + .entry--partner, .entry--partner.entry--photo + .entry--me {
    margin-top: -86rpx;
    &.entry--photo { margin-top: -210rpx; }
  }
  .entry::before { content: ''; position: absolute; top: 26rpx; width: 14rpx; height: 14rpx; border: 5rpx solid #fcf7f3; border-radius: 50%; }
  .entry--me::before { right: -37rpx; background: #bf6557; }
  .entry--partner::before { left: -37rpx; background: #64829a; }
  .excerpt { align-items: baseline; font-size: 28rpx; line-height: 1.65; word-break: break-all; }
  .excerpt text:first-child { -webkit-line-clamp: 3; }
}
.shared-date { position: relative; display: flex; flex-direction: column; align-items: center; padding-bottom: 28rpx; }
.date-label { display: flex; align-items: center; gap: 12rpx; padding: 6rpx 22rpx; border: 1rpx solid #ebdcd1; border-radius: 40rpx; background: #fffaf6; color: #785b50; font-size: 28rpx; font-weight: 700; }
.date-label--both { color: #994f44; border-color: #f2c7bc; background: #ffede7; }
.weekday { font-size: 22rpx; font-weight: 500; }
.shared-note { margin-top: 8rpx; padding: 0 15rpx; border-radius: 24rpx; background: #fcf7f3; color: #a15c51; font-size: 23rpx; }
.byline, .name-row, .mood-row { display: flex; align-items: center; }
.byline { gap: 12rpx; min-height: 76rpx; }
.entry--me .byline { flex-direction: row-reverse; }
.entry--me .name-row, .entry--me .mood-row { justify-content: flex-end; }
.avatar { display: flex; flex: none; width: 68rpx; height: 68rpx; border-radius: 50%; align-items: center; justify-content: center; overflow: hidden; border: 4rpx solid #fff; box-shadow: 0 2rpx 8rpx #7844331a; background: #f6d4c2; color: #904d40; font-size: 24rpx; }
.entry--partner .avatar { background: #dce8ef; color: #526f85; }
.portrait { width: 100%; height: 100%; }
.identity { flex: 1; min-width: 0; }
.name-row, .mood-row { gap: 7rpx; }
.name, .emotion { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; min-width: 0; }
.name { font-size: 26rpx; font-weight: 700; }
.mood-row { margin-top: 4rpx; color: #795f56; font-size: 22rpx; }
.time { margin-left: 4rpx; color: #8b7268; font-size: 21rpx; flex: none; }
</style>
