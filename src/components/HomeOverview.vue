<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import type { Anniversary, Relationship, UserProfile } from '@/types/domain'
import { formatAnniversaryDate, getAnniversaryStatus } from '@/utils/anniversary'
import { getTogetherDayDuration } from '@/utils/together-day'

const props = defineProps<{
  user: UserProfile
  relationship: Relationship | null
  dayCounter: Anniversary | null
  nearest: Anniversary | null
  nearestLoading: boolean
  nearestError: boolean
  thingsLoading: boolean
  thingsError: boolean
  nextThingTitle: string
  pendingCount: number
  completedCount: number
}>()
const emit = defineEmits<{
  together: []
  counter: [id: string]
  anniversary: []
  retryAnniversary: []
  littleThings: []
}>()
const startDate = computed(() => props.relationship?.togetherSince || (!props.relationship ? props.dayCounter?.date : '') || '')
const duration = computed(() => startDate.value ? getTogetherDayDuration(startDate.value) : null)
const durationText = computed(() => {
  if (!duration.value) return ''
  const { years, months, days } = duration.value
  return `${years ? `${years} 年 ` : ''}${months ? `${months} 个月 ` : ''}${days} 天`
})
const openDuration = () => {
  if (props.relationship) emit('together')
  else if (props.dayCounter) emit('counter', props.dayCounter.id)
}
const thingsSummary = computed(() => props.pendingCount || props.completedCount
  ? `${props.pendingCount} 件待完成 · ${props.completedCount} 件已完成`
  : '从 100 件小事里找点灵感')
</script>

<template>
  <view class="home-overview">
    <view class="home-intro">
      <view class="home-intro__top">
        <view class="home-intro__copy">
          <text class="home-intro__brand">LOVE ARCHIVE</text>
          <text class="home-intro__title">今天，也值得被好好收藏</text>
        </view>
        <view class="home-avatars" aria-label="双方头像">
          <view class="home-avatar">
            <image v-if="user.avatarUrl" :src="user.avatarUrl" mode="aspectFill" />
            <text v-else>{{ user.isLoggedIn ? user.initial : '我' }}</text>
          </view>
          <view class="home-avatar home-avatar--partner">
            <image v-if="relationship?.partnerAvatarUrl" :src="relationship.partnerAvatarUrl" mode="aspectFill" />
            <text v-else>{{ relationship?.partnerInitial || 'TA' }}</text>
          </view>
        </view>
      </view>
      <text class="home-intro__subtitle">{{ relationship ? `你和 ${relationship.partnerName} 的心情，都有安放的地方。` : user.isLoggedIn ? '记录心情，也记住值得期待的日子。' : '记录心情，也记住值得期待的日子；保存时再登录。' }}</text>
    </view>

    <view v-if="relationship || dayCounter" class="home-duration" :class="{ 'home-duration--counter': !relationship }" role="button" :aria-label="relationship ? '查看在一起的日子' : `查看日子计数：${dayCounter?.title}`" hover-class="home-pressed" @tap="openDuration">
      <view class="home-duration__icon"><AppIcon :name="relationship ? 'heart' : 'counter'" :size="23" :filled="Boolean(relationship)" /></view>
      <view class="home-duration__copy">
        <text class="home-duration__label">{{ relationship ? '我们已经在一起' : dayCounter?.title }}</text>
        <text v-if="duration" class="home-duration__value">{{ durationText }}</text>
        <text v-else class="home-duration__setup">记下开始的那一天</text>
        <text v-if="duration" class="home-duration__note">{{ relationship ? '相伴' : '记录' }}第 {{ duration.totalDays }} 天 · 从 {{ startDate.replace(/-/g, '.') }} 开始</text>
      </view>
      <AppIcon name="chevron" :size="14" />
    </view>

    <view class="home-highlights">
      <view class="home-tile home-tile--days" role="button" :aria-label="nearestError ? '重新加载重要日子' : '查看重要日子'" hover-class="home-pressed" @tap="nearestError ? emit('retryAnniversary') : emit('anniversary')">
        <view class="home-tile__heading"><view class="home-tile__label"><AppIcon name="calendar" :size="17" /><text>重要日子</text></view><AppIcon name="chevron" :size="12" /></view>
        <view v-if="nearestLoading && !nearest" class="home-tile__body" aria-label="正在加载重要日子"><view class="home-skeleton home-skeleton--title" /><view class="home-skeleton home-skeleton--caption" /></view>
        <view v-else class="home-tile__body">
          <text class="home-tile__title">{{ nearest?.title || (nearestError ? '暂时没有加载出来' : '记住每一个特别日子') }}</text>
          <text class="home-tile__caption">{{ nearest ? formatAnniversaryDate(nearest) : (nearestError ? '轻点卡片，重新加载' : '纪念日、生日与初次相遇') }}</text>
        </view>
        <text class="home-tile__footer home-tile__footer--days">{{ nearest ? getAnniversaryStatus(nearest) : '把值得期待的日子收好' }}</text>
      </view>

      <view class="home-tile home-tile--things" role="button" aria-label="查看一起做的小事" hover-class="home-pressed" @tap="emit('littleThings')">
        <view class="home-tile__heading"><view class="home-tile__label"><AppIcon name="little-things" :size="18" /><text>一起做的小事</text></view><AppIcon name="chevron" :size="12" /></view>
        <view v-if="thingsLoading" class="home-tile__body" aria-label="正在加载小事清单"><view class="home-skeleton home-skeleton--title" /><view class="home-skeleton home-skeleton--caption" /></view>
        <view v-else class="home-tile__body">
          <text class="home-tile__title">{{ thingsError ? '打开我们的清单' : nextThingTitle || '攒一点共同的期待' }}</text>
          <text class="home-tile__caption">{{ thingsError ? '进入清单重新加载' : nextThingTitle ? '下一件，想和你一起完成' : '小小的计划，慢慢地实现' }}</text>
        </view>
        <text class="home-tile__footer">{{ thingsError ? '查看小事清单' : thingsSummary }}</text>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.home-intro { padding: 5rpx 2rpx 25rpx; }
.home-intro__top { display: flex; gap: 20rpx; align-items: center; justify-content: space-between; }
.home-intro__copy { min-width: 0; flex: 1; }
.home-intro__brand, .home-intro__title, .home-intro__subtitle { display: block; }
.home-intro__brand { color: #a1695f; font-size: 18rpx; font-weight: 700; letter-spacing: 4rpx; }
.home-intro__title { margin-top: 10rpx; color: #4b3733; font-size: 35rpx; font-weight: 750; line-height: 1.45; }
.home-intro__subtitle { margin-top: 7rpx; color: #8a736c; font-size: 21rpx; line-height: 1.6; }
.home-avatars { display: flex; flex: none; align-items: center; justify-content: flex-end; }
.home-avatar { display: flex; overflow: hidden; width: 58rpx; height: 58rpx; flex: none; align-items: center; justify-content: center; border: 4rpx solid #fff8f4; border-radius: 50%; background: #f0c4ae; color: #7a5044; font-size: 19rpx; font-weight: 700; }
.home-avatar--partner { margin-left: -14rpx; background: #d7e2e8; color: #5c7686; }
.home-avatar image { display: block; width: 100%; height: 100%; border-radius: inherit; }
.home-duration { position: relative; display: flex; overflow: hidden; gap: 20rpx; min-height: 166rpx; margin: 4rpx 0 24rpx; padding: 25rpx 23rpx; align-items: center; border: 1rpx solid #edcfc7; border-radius: 28rpx; background: linear-gradient(135deg, #fffaf7 0%, #fdebe7 100%); color: #a4675b; box-shadow: 0 10rpx 30rpx rgba(129, 73, 61, .07); }
.home-duration::after { position: absolute; right: -62rpx; bottom: -86rpx; width: 170rpx; height: 170rpx; border-radius: 50%; background: rgba(221, 134, 116, .09); content: ''; pointer-events: none; }
.home-duration__icon { position: relative; z-index: 1; display: flex; width: 68rpx; height: 68rpx; flex: none; align-items: center; justify-content: center; border-radius: 23rpx; background: #f7ddd5; }
.home-duration__copy { flex: 1; min-width: 0; }
.home-duration__label, .home-duration__value, .home-duration__setup, .home-duration__note { position: relative; z-index: 1; display: block; }
.home-duration__label { overflow: hidden; max-width: 100%; color: #80665f; font-size: 21rpx; text-overflow: ellipsis; white-space: nowrap; }
.home-duration__value { margin-top: 2rpx; color: #a65348; font-size: 41rpx; font-weight: 800; letter-spacing: 1rpx; line-height: 1.35; }
.home-duration__setup { margin-top: 7rpx; color: #9b665d; font-size: 29rpx; font-weight: 700; }
.home-duration__note { margin-top: 3rpx; color: #8f7770; font-size: 19rpx; line-height: 1.5; }
.home-duration--counter { border-color: #dce5dc; background: #f5f8f2; color: #6e8875; }
.home-duration--counter::after { background: rgba(117, 152, 126, .08); }
.home-duration--counter .home-duration__icon { background: #e5ecdf; }
.home-duration--counter .home-duration__value { color: #617b67; }
.home-highlights { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 18rpx; }
.home-tile { display: flex; min-width: 0; min-height: 238rpx; padding: 23rpx 21rpx 21rpx; flex-direction: column; border: 1rpx solid #ecddd1; border-radius: 25rpx; background: #fff8ef; }
.home-tile--things { border-color: #dee4d8; background: #f4f7ee; }
.home-tile__heading { display: flex; align-items: center; justify-content: space-between; color: #a0836f; }
.home-tile__label { display: flex; align-items: center; gap: 8rpx; color: #8e6752; font-size: 22rpx; font-weight: 600; }
.home-tile--things .home-tile__label, .home-tile--things .home-tile__heading { color: #718364; }
.home-tile__body { min-width: 0; min-height: 110rpx; padding-top: 24rpx; }
.home-tile__title { display: block; overflow: hidden; color: #574239; font-size: 27rpx; font-weight: 700; line-height: 1.5; text-overflow: ellipsis; white-space: nowrap; }
.home-tile__caption { display: block; overflow: hidden; margin-top: 7rpx; color: #897466; font-size: 20rpx; line-height: 1.6; text-overflow: ellipsis; white-space: nowrap; }
.home-tile__footer { display: block; margin-top: auto; padding-top: 15rpx; color: #718060; font-size: 20rpx; line-height: 1.5; }
.home-tile__footer--days { color: #a0644c; font-size: 23rpx; font-weight: 650; }
.home-skeleton { height: 24rpx; border-radius: 8rpx; background: rgba(181, 153, 129, .13); }
.home-skeleton--title { width: 82%; margin-top: 6rpx; }
.home-skeleton--caption { width: 65%; height: 18rpx; margin-top: 15rpx; }
.home-pressed { opacity: .7; }
[role='button'] { cursor: pointer; transition: opacity .18s ease; }
[role='button']:focus-visible { outline: 2px solid #a96c5d; outline-offset: 3px; }
@media (prefers-reduced-motion: reduce) { [role='button'] { transition: none; } }
</style>
