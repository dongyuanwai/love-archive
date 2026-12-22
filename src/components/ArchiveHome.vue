<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import MessageInbox from '@/components/MessageInbox.vue'
import { useMessageNoticesStore } from '@/stores/message-notices'
import AppIcon from '@/components/AppIcon.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import RecordCard from '@/components/RecordCard.vue'
import HomeOverview from '@/components/HomeOverview.vue'
import HomeWorkBreakEntry from '@/components/HomeWorkBreakEntry.vue'
import { useAnniversaryStore } from '@/stores/anniversary'
import { useArchiveStore } from '@/stores/archive'
import { useLittleThingsStore } from '@/stores/little-things'
import type { AuthorId, MoodRecord } from '@/types/domain'
import { listMoods, type MoodListScope } from '@/api/moods'
import { acceptRelationshipInvite, createRelationshipInvite, getCurrentRelationship } from '@/api/relationships'
import { addReaction, removeReaction } from '@/api/reactions'
import { getMoodDetail } from '@/api/moods'
import { ApiError } from '@/api/request'
import { isShow } from '@/utils/mood-entries'
import type { WorkBreakCounts } from '@/utils/work-breaks'
const props = withDefaults(defineProps<{ overview?: boolean; workBreakCounts?: WorkBreakCounts | null }>(), { overview: true, workBreakCounts: null })
const showMoodFeed = computed(() => !props.overview || isShow.value)

const store = useArchiveStore()
const messageNotices = useMessageNoticesStore()
const anniversaryStore = useAnniversaryStore()
const littleThings = useLittleThingsStore()
const goLittleThings = () => uni.navigateTo({ url: '/pages/little-things/index' })
type ArchiveFilter = 'all' | 'me' | 'partner'
interface FeedState {
  items: MoodRecord[]
  page: number
  total: number
  loaded: boolean
  loading: boolean
  showLoading: boolean
  loadingMore: boolean
  error: string
  loadMoreError: string
}

const filterKeys: ArchiveFilter[] = ['all', 'me', 'partner']
const createFeedState = (): FeedState => ({
  items: [],
  page: 1,
  total: 0,
  loaded: false,
  loading: false,
  showLoading: false,
  loadingMore: false,
  error: '',
  loadMoreError: '',
})
const filter = ref<ArchiveFilter>('all')
const feeds = reactive<Record<ArchiveFilter, FeedState>>({
  all: { ...createFeedState(), loading: store.user.isLoggedIn },
  me: createFeedState(),
  partner: createFeedState(),
})
const pageSize = 10
const respondingId = ref('')
const inviteLoading = ref(false)
const inviteError = ref('')
const bindingMode = ref<'invite' | 'enter'>('invite')
const inviteInput = ref('')
const bindingLoading = ref(false)
const feedRequestIds: Record<ArchiveFilter, number> = { all: 0, me: 0, partner: 0 }
let contextRequestId = 0

const ensureInviteCode = async () => {
  if (!store.user.isLoggedIn || store.activeRelationship || store.inviteCode || inviteLoading.value) return
  inviteLoading.value = true
  inviteError.value = ''
  try {
    store.setInvite(await createRelationshipInvite())
  } catch (error) {
    inviteError.value = error instanceof Error ? error.message : '邀请码生成失败'
  } finally {
    inviteLoading.value = false
  }
}

const toListScope = (value: ArchiveFilter): MoodListScope => value === 'me' ? 'mine' : value
const activeFeed = computed(() => feeds[filter.value])
const records = computed(() => activeFeed.value.items)
const recordsLoading = computed(() => activeFeed.value.showLoading)
const loadingMore = computed(() => activeFeed.value.loadingMore)
const recordsError = computed(() => activeFeed.value.error)
const loadMoreError = computed(() => activeFeed.value.loadMoreError)
const hasMore = computed(() => records.value.length < activeFeed.value.total)
const showListEnd = computed(() => activeFeed.value.loaded && !hasMore.value && activeFeed.value.total >= pageSize)

const resetFeeds = () => {
  filterKeys.forEach((key) => Object.assign(feeds[key], createFeedState()))
}

const handleExpiredSession = (error: unknown) => {
  if (!(error instanceof ApiError) || error.statusCode !== 401) return false
  store.logout()
  anniversaryStore.reset()
  resetFeeds()
  return true
}

const updateCachedRecord = (record: MoodRecord) => {
  filterKeys.forEach((key) => {
    const index = feeds[key].items.findIndex((item) => item.id === record.id)
    if (index >= 0) feeds[key].items[index] = record
  })
}

const loadRecords = async (scope: ArchiveFilter = filter.value, showLoading = true) => {
  if (!showMoodFeed.value) return
  if (!store.user.isLoggedIn) {
    resetFeeds()
    store.replaceRecords([])
    store.setCurrentRelationship({ active: false, relationship: null })
    return
  }
  const feed = feeds[scope]
  const requestId = ++feedRequestIds[scope]
  feed.loading = true
  feed.showLoading = showLoading
  feed.error = ''
  feed.loadMoreError = ''
  try {
    const moodPage = await listMoods({ page: 1, pageSize, scope: toListScope(scope) }, store.user.id)
    if (requestId !== feedRequestIds[scope] || !store.user.isLoggedIn) return
    feed.items = moodPage.items
    feed.page = moodPage.pagination.page
    feed.total = moodPage.pagination.total
    feed.loaded = true
    moodPage.items.forEach((record) => store.upsertRecord(record))
  } catch (error) {
    if (requestId !== feedRequestIds[scope] || !store.user.isLoggedIn) return
    if (handleExpiredSession(error)) return
    feed.error = error instanceof Error ? error.message : '心情列表加载失败'
  } finally {
    if (requestId === feedRequestIds[scope]) {
      feed.loading = false
      feed.showLoading = false
    }
  }
}

const loadPageContext = async () => {
  const requestId = ++contextRequestId
  if (!store.user.isLoggedIn) {
    store.setCurrentRelationship({ active: false, relationship: null })
    return
  }
  try {
    const relationshipResult = await getCurrentRelationship()
    if (requestId !== contextRequestId || !store.user.isLoggedIn) return
    store.setCurrentRelationship(relationshipResult)
    if (filter.value === 'partner' && !relationshipResult.active) void ensureInviteCode()
  } catch (error) {
    if (requestId !== contextRequestId || !store.user.isLoggedIn) return
    if (handleExpiredSession(error)) return
    console.warn('首页状态加载失败', error)
  }
}

const loadMoreRecords = async () => {
  const scope = filter.value
  const feed = feeds[scope]
  if (!showMoodFeed.value || !store.user.isLoggedIn || feed.loading || feed.loadingMore || feed.items.length >= feed.total) return
  const requestId = feedRequestIds[scope]
  const userId = store.user.id
  feed.loadingMore = true
  feed.loadMoreError = ''
  try {
    const moodPage = await listMoods(
      { page: feed.page + 1, pageSize, scope: toListScope(scope) },
      userId,
    )
    if (requestId !== feedRequestIds[scope] || !store.user.isLoggedIn || store.user.id !== userId) return
    const existingIds = new Set(feed.items.map((record) => record.id))
    feed.items.push(...moodPage.items.filter((record) => !existingIds.has(record.id)))
    feed.page = moodPage.pagination.page
    feed.total = moodPage.pagination.total
    moodPage.items.forEach((record) => store.upsertRecord(record))
  } catch (error) {
    if (requestId !== feedRequestIds[scope] || !store.user.isLoggedIn || store.user.id !== userId) return
    feed.loadMoreError = error instanceof Error ? error.message : '加载更多心情失败'
  } finally {
    if (requestId === feedRequestIds[scope]) feed.loadingMore = false
  }
}

const refresh = () => {
  if (store.user.isLoggedIn) {
    if (props.overview) {
      void anniversaryStore.loadNearest(store.user.id, true)
      void littleThings.reload()
      void messageNotices.load()
    }
  } else {
    anniversaryStore.reset()
    messageNotices.reset()
    void littleThings.reload()
  }
  filterKeys.forEach((key) => {
    if (key !== filter.value) feeds[key].loaded = false
  })
  void loadRecords(filter.value, !activeFeed.value.loaded)
  void loadPageContext()
}
onMounted(refresh)
watch(showMoodFeed, (visible) => {
  if (visible) void loadRecords(filter.value, !activeFeed.value.loaded)
})
onUnmounted(() => {
  contextRequestId += 1
  filterKeys.forEach((key) => { feedRequestIds[key] += 1 })
})
defineExpose({ refresh, loadMoreRecords })

watch(() => store.user.isLoggedIn ? store.user.id : '', () => {
  contextRequestId += 1
  filterKeys.forEach((key) => { feedRequestIds[key] += 1 })
  resetFeeds()
}, { flush: 'sync' })

const filters: { label: string; value: ArchiveFilter }[] = [
  { label: '全部', value: 'all' }, { label: '我的', value: 'me' }, { label: 'TA 的', value: 'partner' },
]
const isUnboundPartnerView = computed(() => store.user.isLoggedIn && filter.value === 'partner' && !store.activeRelationship)
const nearestAnniversary = computed(() => store.user.isLoggedIn ? anniversaryStore.nearestItem : null)
const homeDayCounter = computed(() => {
  if (!store.user.isLoggedIn || store.activeRelationship) return null
  return anniversaryStore.sortedItems.find((item) => item.kind === 'day_counter') || null
})
const retryNearestAnniversary = () => {
  if (store.user.isLoggedIn) void anniversaryStore.loadNearest(store.user.id, true)
}

const openRecord = (id: string) => uni.navigateTo({ url: `/pages/record/detail?id=${id}` })
const openMessageInbox = () => uni.navigateTo({ url: '/pages/reactions/index' })
const openDayCounter = (id: string) => uni.navigateTo({ url: `/pages/anniversary/edit?id=${id}` })
const respondToMood = async (id: string) => {
  const record = records.value.find((item) => item.id === id)
  if (!record) return
  if (record.authorId === 'me') {
    uni.showToast({ title: '这是你自己的心情', icon: 'none' })
    return
  }
  if (respondingId.value) return
  respondingId.value = id
  try {
    const hasReacted = record.mood === 'happy' ? record.likedByPartner : record.huggedByPartner
    if (hasReacted) await removeReaction(id)
    else await addReaction(id)
    const updatedRecord = await getMoodDetail(id, store.user.id)
    updateCachedRecord(updatedRecord)
    store.upsertRecord(updatedRecord)
  } catch (error) {
    uni.showToast({ title: error instanceof Error ? error.message : '回应失败，请稍后重试', icon: 'none' })
  } finally {
    respondingId.value = ''
  }
}
const goCreate = () => uni.navigateTo({ url: '/pages/create/index' })
const goAnniversary = () => uni.switchTab({ url: '/pages/anniversary/index' })
const goTogetherDay = () => uni.navigateTo({ url: '/pages/together-day/edit' })
const copyInviteCode = () => {
  if (!store.inviteCode) return
  uni.setClipboardData({
    data: store.inviteCode,
    success: () => uni.showToast({ title: '邀请码已复制', icon: 'success' }),
  })
}
const regenerateInvite = async () => {
  store.clearInvite()
  await ensureInviteCode()
}
const acceptInvite = () => {
  const normalizedCode = inviteInput.value.trim()
  if (!/^\d{6}$/.test(normalizedCode)) {
    uni.showToast({ title: '请输入 6 位数字邀请码', icon: 'none' })
    return
  }
  uni.showModal({
    title: '确认共同存档？',
    content: '绑定后，双方可以查看绑定期间对彼此公开的记录和情绪统计。',
    confirmText: '确认绑定',
    confirmColor: '#d87263',
    success: async (result) => {
      if (!result.confirm) return
      bindingLoading.value = true
      try {
        await acceptRelationshipInvite(normalizedCode)
        store.setCurrentRelationship(await getCurrentRelationship())
        inviteInput.value = ''
        feeds.partner.loaded = false
        await Promise.all([loadPageContext(), loadRecords(filter.value)])
        uni.showToast({ title: '绑定成功', icon: 'success' })
      } catch (error) {
        uni.showToast({ title: error instanceof Error ? error.message : '绑定失败，请稍后重试', icon: 'none' })
      } finally {
        bindingLoading.value = false
      }
    },
  })
}
watch(filter, (value) => {
  if (value === 'partner' && !store.activeRelationship) void ensureInviteCode()
  if (!feeds[value].loaded && value !== 'all' && feeds.all.loaded) {
    const authorId: AuthorId = value === 'me' ? 'me' : 'partner'
    feeds[value].items = feeds.all.items.filter((record) => record.authorId === authorId)
  }
  if (!feeds[value].loaded) void loadRecords(value)
})
</script>

<template>
  <view class="page-shell archive-page">
    <HomeOverview
      v-if="overview"
      :user="store.user"
      :relationship="store.activeRelationship"
      :day-counter="homeDayCounter"
      :nearest="nearestAnniversary"
      :nearest-loading="store.user.isLoggedIn && anniversaryStore.nearestLoading && !anniversaryStore.nearestLoaded"
      :nearest-error="Boolean(store.user.isLoggedIn && anniversaryStore.nearestError && !nearestAnniversary)"
      :things-loading="store.user.isLoggedIn && littleThings.loading && !littleThings.loaded"
      :things-error="Boolean(littleThings.error && !littleThings.loaded)"
      :next-thing-title="littleThings.pending[0]?.title || ''"
      :pending-count="littleThings.pending.length"
      :completed-count="littleThings.completed.length"
      @together="goTogetherDay"
      @counter="openDayCounter"
      @anniversary="goAnniversary"
      @retry-anniversary="retryNearestAnniversary"
      @little-things="goLittleThings"
    />

    <view v-if="overview" class="home-work-break-slot">
      <HomeWorkBreakEntry :counts="workBreakCounts" />
    </view>
    <view v-if="overview" class="home-reactions">
      <MessageInbox
        compact
        :notices="messageNotices.unread"
        :unread-count="messageNotices.unreadCount"
        @open-inbox="openMessageInbox"
      />
    </view>

    <template v-if="showMoodFeed">
      <view class="feed-heading">
        <text class="section-title">心情存档</text>
        <text v-if="overview" class="feed-heading__note">把日常，慢慢写成回忆</text>
        <view v-else class="diary-create" role="button" hover-class="heading-action--pressed" @tap="goCreate"><AppIcon name="plus" :size="18" /><text>记录心情</text></view>
      </view>
      <view class="feed-tabs" role="tablist" aria-label="筛选心情">
        <view
          v-for="option in filters"
          :key="option.value"
          class="feed-tab"
          :class="{ 'feed-tab--active': filter === option.value }"
          role="tab"
          :aria-selected="filter === option.value"
          hover-class="heading-action--pressed"
          @tap="filter = option.value"
        ><text>{{ option.label }}</text><view class="feed-tab__indicator" /></view>
      </view>

      <view v-if="isUnboundPartnerView" class="partner-invite-empty card">
        <view class="partner-invite-empty__icon"><AppIcon name="link" :size="27" /></view>
        <text class="partner-invite-empty__title">邀请 TA 一起收藏心情</text>
        <text class="partner-invite-empty__desc">绑定后，这里会出现 TA 在绑定期间与你分享的心情。以前的记录不会自动公开。</text>
        <view class="binding-mode">
          <button :class="{ active: bindingMode === 'invite' }" @tap="bindingMode = 'invite'">邀请 TA</button>
          <button :class="{ active: bindingMode === 'enter' }" @tap="bindingMode = 'enter'">输入邀请码</button>
        </view>
        <template v-if="bindingMode === 'invite'">
          <view class="invite-code-box">
            <text class="invite-code-box__label">你的专属邀请码</text>
            <text v-if="store.inviteCode" class="invite-code-box__value">{{ store.inviteCode }}</text>
            <text v-else-if="inviteLoading" class="invite-code-box__status">正在生成邀请码…</text>
            <text v-else class="invite-code-box__status">{{ inviteError || '暂时没有可用邀请码' }}</text>
            <text class="invite-code-box__tip">邀请码 24 小时内有效，仅能使用一次</text>
          </view>
          <button v-if="store.inviteCode" class="invite-copy" @tap="copyInviteCode">复制邀请码</button>
          <button v-else class="invite-copy" :loading="inviteLoading" :disabled="inviteLoading" @tap="ensureInviteCode">生成邀请码</button>
          <button class="invite-secondary" :loading="inviteLoading" :disabled="inviteLoading" @tap="regenerateInvite">重新生成</button>
        </template>
        <template v-else>
          <view class="invite-enter-box">
            <text class="invite-code-box__label">输入 TA 发来的邀请码</text>
            <input v-model="inviteInput" class="invite-code-input" type="number" maxlength="6" placeholder="例如 083726" confirm-type="done" @confirm="acceptInvite" />
            <text class="invite-code-box__tip">绑定前的记录不会自动向对方公开</text>
          </view>
          <button class="invite-copy" :loading="bindingLoading" :disabled="bindingLoading" @tap="acceptInvite">确认并绑定</button>
        </template>
      </view>
      <view v-else-if="records.length" class="feed" :class="{ 'feed--refreshing': recordsLoading }">
        <RecordCard v-for="record in records" :key="record.id" :record="record" :responding="respondingId === record.id" @respond="respondToMood" @open="openRecord" />
        <view class="feed-footer">
          <LoadingIndicator v-if="loadingMore" text="正在打开更早的心情…" compact />
          <button v-else-if="loadMoreError" @tap="loadMoreRecords">加载失败，点击重试</button>
          <text v-else-if="showListEnd">已经看完所有心情了</text>
        </view>
      </view>
      <view v-else-if="recordsLoading" class="feed feed-skeleton" aria-label="正在加载心情存档">
        <view v-for="item in 2" :key="item" class="record-skeleton card home-skeleton">
          <view class="record-skeleton__head">
            <view class="skeleton-record-author"><view class="skeleton-block skeleton-record-avatar" /><view><view class="skeleton-block skeleton-line skeleton-record-name" /><view class="skeleton-block skeleton-line skeleton-record-time" /></view></view>
            <view class="skeleton-block skeleton-record-chip" />
          </view>
          <view class="skeleton-block skeleton-line skeleton-record-content skeleton-record-content--long" />
          <view class="skeleton-block skeleton-line skeleton-record-content" />
          <view class="record-skeleton__footer"><view class="skeleton-block skeleton-record-action" /><view class="skeleton-block skeleton-record-action skeleton-record-action--wide" /></view>
        </view>
      </view>
      <view v-else-if="recordsError" class="empty-state card">
        <text class="empty-state__title">心情存档暂时没有打开</text>
        <text class="empty-state__desc">{{ recordsError }}</text>
        <button class="retry-button" @tap="loadRecords()">重新加载</button>
      </view>
      <view v-else class="empty-state card">
        <text class="empty-state__title">这里还没有心情</text>
        <text class="empty-state__desc">不需要写得完美，留下此刻就很好。</text>
        <button class="empty-create" @tap="goCreate">{{ store.user.isLoggedIn ? '记录第一条心情' : '先试着记录此刻' }}</button>
      </view>
    </template>
  </view>
</template>

<style scoped lang="scss">
.archive-page { padding: 20rpx 30rpx calc(184rpx + env(safe-area-inset-bottom)); background: linear-gradient(170deg, #fbecef 0, #fcf3ee 400rpx, #fbf8f4 850rpx, #fbf8f4 100%); }
.diary-create { display: flex; min-height: 72rpx; gap: 8rpx; align-items: center; justify-content: center; color: #a46052; font-size: 24rpx; }
.home-work-break-slot { margin: 20rpx 0 24rpx; }
.home-reactions { margin: 24rpx 0 28rpx; }
.feed-heading { display: flex; gap: 16rpx; align-items: center; justify-content: space-between; }
.feed-heading .section-title { margin: 0; color: #4b3733; font-size: 32rpx; letter-spacing: 0; }
.feed-heading__note { color: #8a756c; font-size: 21rpx; }
.feed-tabs { display: flex; gap: 38rpx; margin-top: 10rpx; padding: 0 2rpx; border-bottom: 1rpx solid #ecdfd7; }
.feed-tab { position: relative; display: flex; min-width: 90rpx; min-height: 80rpx; padding: 0 10rpx 4rpx; align-items: center; justify-content: center; color: #8a776e; font-size: 25rpx; cursor: pointer; }
.feed-tab--active { color: #a46052; font-weight: 700; }
.feed-tab__indicator { position: absolute; bottom: -1rpx; left: 50%; width: 26rpx; height: 5rpx; border-radius: 99rpx; background: transparent; transform: translateX(-50%); }
.feed-tab--active .feed-tab__indicator { background: #c68372; }
.feed-tab:focus-visible { outline: 2px solid #a96c5d; outline-offset: -2px; border-radius: 12rpx; }
.heading-action--pressed { opacity: .65; }
.feed :deep(.record.card) { border-color: #eee4dd; border-radius: 26rpx; box-shadow: 0 5rpx 18rpx rgba(91, 61, 44, .035); }
.feed { display: grid; gap: 24rpx; margin-top: 24rpx; }
.feed-footer { display: flex; min-height: 72rpx; align-items: center; justify-content: center; color: #948681; font-size: 21rpx; text-align: center; }
.feed-footer button { min-height: 64rpx; padding: 0 24rpx; background: transparent; color: #a45e53; font-size: 21rpx; line-height: 64rpx; }
.empty-state { margin-top: 22rpx; }
.retry-button, .empty-create { display: flex; min-height: 72rpx; margin: 22rpx auto 0; padding: 0 28rpx; align-items: center; justify-content: center; border-radius: 20rpx; background: #d87263; color: #fff; font-size: 23rpx; font-weight: 700; line-height: 1; }
.home-skeleton{pointer-events:none}.skeleton-block{overflow:hidden;border:0;background:linear-gradient(100deg,#f3e6e4 20%,#fbeeed 42%,#f3e6e4 64%);background-size:220% 100%;animation:skeleton-shimmer 1.35s ease-in-out infinite}.skeleton-line{border-radius:999rpx}.record-skeleton{min-height:300rpx;padding:28rpx 26rpx 24rpx}.record-skeleton__head,.skeleton-record-author,.record-skeleton__footer{display:flex;align-items:center}.record-skeleton__head{justify-content:space-between}.skeleton-record-author{gap:18rpx}.skeleton-record-avatar{width:68rpx;height:68rpx;flex:none;border-radius:21rpx}.skeleton-record-name{width:116rpx;height:26rpx}.skeleton-record-time{width:142rpx;height:22rpx;margin-top:7rpx}.skeleton-record-chip{width:112rpx;height:48rpx;border-radius:999rpx}.skeleton-record-content{width:82%;height:26rpx;margin-top:14rpx}.skeleton-record-content--long{width:100%;margin-top:28rpx}.record-skeleton__footer{gap:16rpx;margin-top:25rpx;padding-top:19rpx;border-top:1rpx solid #f1e8e3}.skeleton-record-action{width:128rpx;height:50rpx;border-radius:16rpx}.skeleton-record-action--wide{flex:1}.feed--refreshing{position:relative;overflow:hidden;pointer-events:none}.feed--refreshing::after{position:absolute;z-index:5;inset:0;content:'';border-radius:26rpx;background:linear-gradient(100deg,rgba(255,250,248,.28) 20%,rgba(245,226,225,.68) 42%,rgba(255,250,248,.28) 64%);background-size:220% 100%;animation:skeleton-shimmer 1.35s ease-in-out infinite}@keyframes skeleton-shimmer{to{background-position:-220% 0}}@media(prefers-reduced-motion:reduce){.skeleton-block,.feed--refreshing::after{animation:none}}
.partner-invite-empty { margin-top: 24rpx; padding: 38rpx 30rpx 30rpx; text-align: center; background: linear-gradient(145deg,#fff,#fff5ed); }.partner-invite-empty__icon{display:flex;width:82rpx;height:82rpx;margin:0 auto;align-items:center;justify-content:center;border-radius:28rpx;background:#eaf2f8;color:#607f98}.partner-invite-empty__title,.partner-invite-empty__desc{display:block}.partner-invite-empty__title{margin-top:22rpx;font-size:30rpx;font-weight:750}.partner-invite-empty__desc{margin:12rpx auto 0;color:#81736f;font-size:22rpx;line-height:1.65}.binding-mode{display:flex;margin-top:26rpx;padding:6rpx;border-radius:20rpx;background:#efe5df}.binding-mode button{display:flex;height:64rpx;flex:1;align-items:center;justify-content:center;border-radius:16rpx;background:transparent;color:#897a76;font-size:23rpx;line-height:1}.binding-mode button.active{background:#fff;color:#9c564d;font-weight:700;box-shadow:0 5rpx 15rpx rgba(90,65,55,.08)}.invite-code-box,.invite-enter-box{margin-top:20rpx;padding:23rpx;border:1rpx dashed #dfc8bb;border-radius:24rpx;background:#fffaf6}.invite-code-box__label,.invite-code-box__value,.invite-code-box__status,.invite-code-box__tip{display:block}.invite-code-box__label{color:#8b7c77;font-size:20rpx}.invite-code-box__value{margin-top:10rpx;color:#77483f;font-size:38rpx;font-weight:800;letter-spacing:5rpx}.invite-code-box__status{margin-top:12rpx;color:#897a76;font-size:23rpx}.invite-code-box__tip{margin-top:10rpx;color:#9d8e8a;font-size:19rpx}.invite-code-input{height:88rpx;margin-top:16rpx;border:1rpx solid #e8d9d1;border-radius:21rpx;background:#fff;color:#674842;font-size:29rpx;font-weight:750;letter-spacing:3rpx;text-align:center}.invite-copy{display:flex;min-height:80rpx;margin-top:22rpx;align-items:center;justify-content:center;border-radius:22rpx;background:#d87263;color:#fff;font-size:25rpx;font-weight:700;line-height:1}.invite-secondary{min-height:62rpx;margin:10rpx auto 0;background:transparent;color:#8f6058;font-size:22rpx;line-height:62rpx}.invite-copy[disabled],.invite-secondary[disabled]{opacity:.58}
</style>
