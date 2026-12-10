<script setup lang="ts">
import { computed, ref } from 'vue'
import { onHide, onReachBottom, onReady, onResize, onShow, onUnload } from '@dcloudio/uni-app'
import ArchiveHome from '@/components/ArchiveHome.vue'
import PersonalizedHome from '@/components/PersonalizedHome.vue'
import AppIcon from '@/components/AppIcon.vue'
import { useArchiveStore } from '@/stores/archive'
import { useWorkBreaksStore } from '@/stores/work-breaks'
import { readHomeVersion, saveHomeVersion, type HomeVersion } from '@/utils/home-appearance'
import { syncTabBarSelection } from '@/utils/tab-bar'
import { useAppShare } from '@/utils/share'
import { millisecondsUntilWorkBreakDayEnds, readTodayWorkBreakCounts } from '@/utils/work-breaks'

useAppShare()
const archive = useArchiveStore()
const workBreaks = useWorkBreaksStore()
const version = ref<HomeVersion>(readHomeVersion(archive.user.id))
const classicHome = ref<InstanceType<typeof ArchiveHome> | null>(null)
const modernHome = ref<InstanceType<typeof PersonalizedHome> | null>(null)
const homeMenuVisible = ref(false)
const localWorkBreakCounts = ref(readTodayWorkBreakCounts())
const workBreakCounts = computed(() => workBreaks.userId ? workBreaks.today?.counts ?? null : localWorkBreakCounts.value)
let workBreakMidnightTimer: ReturnType<typeof setTimeout> | undefined
const stopWorkBreakRefresh = () => { clearTimeout(workBreakMidnightTimer) }
const refreshWorkBreakCount = () => {
  const useServerDate = Boolean(workBreaks.userId)
  if (useServerDate) void workBreaks.refresh().catch(() => undefined)
  else localWorkBreakCounts.value = readTodayWorkBreakCounts()
  stopWorkBreakRefresh()
  workBreakMidnightTimer = setTimeout(refreshWorkBreakCount, millisecondsUntilWorkBreakDayEnds(useServerDate))
}

// 自定义导航让背景延伸至状态栏；交互区域仍避开真实胶囊位置。
const readNavigationLayout = () => {
  let statusHeight = 0
  let barHeight = 44
  let sideInset = 96
  try {
    const info = uni.getWindowInfo()
    statusHeight = Math.max(0, info.statusBarHeight || info.safeArea?.top || 0)
    // #ifdef MP-WEIXIN
    const menu = uni.getMenuButtonBoundingClientRect()
    if (menu.height > 0 && menu.top >= statusHeight) {
      barHeight = menu.height + (menu.top - statusHeight) * 2
      sideInset = Math.max(96, info.windowWidth - menu.left + 8)
    }
    // #endif
  } catch {
    // 首次进入时胶囊信息可能尚未就绪，onReady 会重新校准。
  }
  return { statusHeight, barHeight, sideInset }
}
const navigation = ref(readNavigationLayout())
const topInset = computed(() => navigation.value.statusHeight + navigation.value.barHeight)
const showCoupleVersionEntry = computed(() => version.value === 'classic' && archive.user.isLoggedIn && Boolean(archive.activeRelationship))
const updateNavigationLayout = () => { navigation.value = readNavigationLayout() }
onReady(updateNavigationLayout)
onResize(updateNavigationLayout)

const switchVersion = () => {
  homeMenuVisible.value = false
  const next = version.value === 'classic' ? 'modern' : 'classic'
  try {
    saveHomeVersion(next, archive.user.id)
  } catch {
    uni.showToast({ title: '已切换，本机偏好暂未保存', icon: 'none' })
  }
  version.value = next
  uni.pageScrollTo({ scrollTop: 0, duration: 0 })
}

onShow(() => {
  homeMenuVisible.value = false
  refreshWorkBreakCount()
  version.value = readHomeVersion(archive.user.id)
  updateNavigationLayout()
  syncTabBarSelection()
  if (version.value === 'classic') classicHome.value?.refresh()
  else modernHome.value?.refresh()
})
onHide(stopWorkBreakRefresh)
onUnload(stopWorkBreakRefresh)
onReachBottom(() => {
  if (version.value === 'classic') void classicHome.value?.loadMoreRecords()
})

const openCoverPicker = () => {
  homeMenuVisible.value = false
  modernHome.value?.openCoverPicker()
}
</script>

<template>
  <page-meta :page-style="version === 'modern' ? 'overflow: hidden; height: 100%;' : 'overflow: visible; height: auto;'" />
  <view class="home-page" :class="{ 'home-page--modern': version === 'modern' }" :style="{ paddingTop: version === 'classic' ? `${topInset}px` : '0px' }">
    <view class="home-navigation" :style="{ paddingTop: `${navigation.statusHeight}px` }">
      <view class="home-navigation__bar" :style="{ height: `${navigation.barHeight}px`, paddingLeft: `${navigation.sideInset}px`, paddingRight: `${navigation.sideInset}px` }">
        <view
          v-if="version === 'modern'"
          class="home-navigation__menu"
          role="button"
          aria-label="打开首页设置"
          hover-class="home-navigation__menu--pressed"
          @tap="homeMenuVisible = true"
        >
          <AppIcon name="more" :size="20" />
        </view>
        <text class="home-navigation__title">爱恋存档</text>
        <view
          v-if="showCoupleVersionEntry"
          class="home-navigation__couple-entry"
          role="button"
          aria-label="打开情侣特别版首页"
          hover-class="home-navigation__couple-entry--pressed"
          @tap="switchVersion"
        >
          <AppIcon name="counter" :size="13" />
          <text>情侣特别版</text>
        </view>
      </view>
    </view>
    <ArchiveHome v-if="version === 'classic'" ref="classicHome" :work-break-counts="workBreakCounts" />
    <PersonalizedHome v-else ref="modernHome" :top-inset="topInset" :work-break-counts="workBreakCounts" />

    <view v-if="homeMenuVisible" class="home-actions-mask" @touchmove.stop.prevent @tap="homeMenuVisible = false">
      <view class="home-actions" :style="{ top: `${topInset + 8}px` }" @tap.stop>
        <view class="home-actions__item" role="button" hover-class="home-actions__item--pressed" @tap="openCoverPicker">
          <view class="home-actions__icon"><AppIcon name="edit" :size="19" /></view>
          <view class="home-actions__copy"><text class="home-actions__title">换封面</text><text class="home-actions__desc">选择默认晚霞或自己的照片</text></view>
        </view>
        <view class="home-actions__divider" />
        <view class="home-actions__item" role="button" hover-class="home-actions__item--pressed" @tap="switchVersion">
          <view class="home-actions__icon"><AppIcon name="counter" :size="19" /></view>
          <view class="home-actions__copy"><text class="home-actions__title">返回旧版</text><text class="home-actions__desc">切换到原来的首页样式</text></view>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.home-page { position: relative; background: #fbecef; }
.home-page--modern { position: fixed; inset: 0; height: 100%; overflow: hidden; }
.home-navigation { position: fixed; top: 0; right: 0; left: 0; z-index: 3; background: #fceef1; pointer-events: none; }
.home-navigation__bar { position: relative; display: flex; align-items: center; justify-content: center; box-sizing: border-box; }
.home-navigation__title { overflow: hidden; color: #000; font-size: 17px; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
.home-page--modern .home-navigation { position: absolute; background: transparent; }
.home-navigation__menu { position: absolute; left: 16px; display: flex; width: 36px; height: 36px; align-items: center; justify-content: center; border: 1rpx solid rgba(255, 255, 255, .7); border-radius: 50%; background: rgba(255, 250, 246, .84); color: #77594f; box-shadow: 0 5rpx 18rpx rgba(78, 51, 39, .09); pointer-events: auto; }
.home-navigation__menu--pressed { opacity: .62; }
.home-navigation__couple-entry { position: absolute; left: 16px; display: flex; min-height: 28px; gap: 4px; padding: 0 8px; align-items: center; justify-content: center; border: 1rpx solid rgba(211, 127, 110, .28); border-radius: 16px; background: rgba(255, 248, 246, .92); color: #b56555; font-size: 10px; font-weight: 600; line-height: 1; white-space: nowrap; box-shadow: 0 3rpx 12rpx rgba(116, 69, 55, .07); pointer-events: auto; }
.home-navigation__couple-entry--pressed { opacity: .62; }
.home-actions-mask { position: fixed; inset: 0; z-index: 1080; background: rgba(55, 39, 34, .18); }
.home-actions { position: fixed; left: 16px; width: 470rpx; overflow: hidden; border: 1rpx solid rgba(228, 205, 192, .8); border-radius: 26rpx; background: rgba(255, 251, 248, .98); box-shadow: 0 18rpx 52rpx rgba(75, 48, 37, .16); }
.home-actions__item { display: flex; min-height: 112rpx; gap: 18rpx; padding: 0 24rpx; align-items: center; }
.home-actions__item--pressed { background: #faeee8; }
.home-actions__icon { display: flex; width: 58rpx; height: 58rpx; flex: none; align-items: center; justify-content: center; border-radius: 19rpx; background: #fae8df; color: #b86e5d; }
.home-actions__copy { flex: 1; min-width: 0; }
.home-actions__title, .home-actions__desc { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.home-actions__title { color: #5c443a; font-size: 26rpx; font-weight: 650; }
.home-actions__desc { margin-top: 5rpx; color: #947b70; font-size: 20rpx; }
.home-actions__divider { height: 1rpx; margin-left: 100rpx; background: #ecddd4; }
</style>
