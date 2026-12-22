<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import HomeCoverEditor from './HomeCoverEditor.vue'
import HomeCoverBackground from './HomeCoverBackground.vue'
import HomeWorkBreakEntry from './HomeWorkBreakEntry.vue'
import { useArchiveStore } from '@/stores/archive'
import { useAnniversaryStore } from '@/stores/anniversary'
import { useLittleThingsStore } from '@/stores/little-things'
import { useMessageNoticesStore } from '@/stores/message-notices'
import {
  getCurrentRelationship,
  getRelationshipCover,
  uploadRelationshipCover,
} from '@/api/relationships'
import { ApiError } from '@/api/request'
import { isShow } from '@/utils/mood-entries'
import type { WorkBreakCounts } from '@/utils/work-breaks'
import { getTogetherDayDuration } from '@/utils/together-day'
import {
  anniversaryKindLabels,
  formatAnniversaryDate,
  getAnniversaryStatus,
} from '@/utils/anniversary'
import { createDefaultHomeCover, readHomeCover, saveHomeCover, type HomeCover } from '@/utils/home-appearance'

withDefaults(defineProps<{ topInset?: number; workBreakCounts?: WorkBreakCounts | null }>(), { topInset: 0, workBreakCounts: null })

const archive = useArchiveStore()
const anniversaries = useAnniversaryStore()
const things = useLittleThingsStore()
const messages = useMessageNoticesStore()
const cover = ref<HomeCover>(readHomeCover(archive.user.id))
const coverPickerVisible = ref(false)
const coverEditorVisible = ref(false)
const shareCoverWithPartner = ref(false)
const savingCover = ref(false)
const contextError = ref(false)
const contextLoading = ref(false)
const today = ref<string | undefined>()
const isRemoteCoverPath = (path?: string) => /^https?:\/\//i.test(path || '')
const displayedCoverMode = ref<HomeCover['mode']>(cover.value.mode)
const coverRepairing = ref(false)
const failedCoverPaths = new Set<string>()
let coverRevision = 0
let requestId = 0
const relationship = computed(() => archive.user.isLoggedIn ? archive.activeRelationship : null)
const counter = computed(() => archive.user.isLoggedIn && !relationship.value
  ? anniversaries.sortedItems.find((item) => item.kind === 'day_counter') : null)
const startDate = computed(() => relationship.value?.togetherSince || counter.value?.date || '')
const duration = computed(() => startDate.value ? getTogetherDayDuration(startDate.value, today.value) : null)
const nearest = computed(() => archive.user.isLoggedIn ? anniversaries.nearestItem : null)
const nearestMeta = computed(() => {
  if (nearest.value) {
    return `${anniversaryKindLabels[nearest.value.kind]} · ${formatAnniversaryDate(nearest.value)}`
  }
  if (anniversaries.nearestError && archive.user.isLoggedIn) return '轻点重新加载'
  return archive.user.isLoggedIn ? '纪念日、生日和每个特别时刻' : '登录后收藏你们的重要日子'
})
const nearestStatus = computed(() => nearest.value
  ? getAnniversaryStatus(nearest.value)
  : anniversaries.nearestError && archive.user.isLoggedIn ? '重试' : '去添加')
const names = computed(() => relationship.value
  ? `${archive.user.name} & ${relationship.value.partnerName}`
  : archive.user.isLoggedIn ? archive.user.name : '爱恋存档')
const durationLabel = computed(() => relationship.value ? '我们已经在一起' : counter.value?.title || '把平凡的日子，过成回忆')
const thingsCaption = computed(() => !archive.user.isLoggedIn ? '从 100 件灵感开始'
  : things.error ? '打开清单，重新试试'
  : things.loading && !things.loaded ? '正在打开清单…'
  : things.pending.length ? `${things.pending.length} 件待完成` : '收藏一点共同的期待')
const messageCaption = computed(() => !archive.user.isLoggedIn ? '登录后，接住彼此的回应'
  : messages.error ? '暂未加载，点击重试'
  : messages.loading && !messages.loaded ? '正在打开消息…'
  : messages.unreadCount ? `${messages.unreadCount} 条未读` : '暂时没有未读消息')
const cacheRemoteCover = (url: string) => new Promise<string>((resolve, reject) => {
  // #ifdef MP-WEIXIN
  uni.downloadFile({
    url,
    success: (download) => {
      if (download.statusCode < 200 || download.statusCode >= 300 || !download.tempFilePath) {
        reject(new Error('封面下载失败'))
        return
      }
      uni.saveFile({
        tempFilePath: download.tempFilePath,
        success: ({ savedFilePath }) => resolve(savedFilePath),
        // 本机空间不足时仍保留本次会话的临时文件，不让页面退回空白状态。
        fail: () => resolve(download.tempFilePath),
      })
    },
    fail: reject,
  })
  // #endif

  // #ifndef MP-WEIXIN
  resolve(url)
  // #endif
})

const createRemoteHomeCover = (
  result: Extract<Awaited<ReturnType<typeof getRelationshipCover>>, { mode: 'custom' }>,
  imagePath: string,
  local?: HomeCover,
): HomeCover => ({
  mode: 'custom',
  imagePath,
  remoteUrl: result.url,
  sourcePath: local?.sourcePath && !isRemoteCoverPath(local.sourcePath)
    ? local.sourcePath
    : imagePath,
  offsetX: local?.offsetX ?? 0,
  offsetY: local?.offsetY ?? 0,
  scale: local?.scale ?? 1,
  isCropped: true,
  cropVersion: 2,
  remoteId: result.id,
  sharedWithPartner: result.sharedWithPartner,
})

const loadRelationshipCover = async (currentRequest: number, revision: number, userId?: string) => {
  const isCurrent = () => currentRequest === requestId && revision === coverRevision
    && !savingCover.value && archive.user.isLoggedIn && archive.user.id === userId
  if (!isCurrent()) return
  try {
    const result = await getRelationshipCover()
    if (!isCurrent()) return
    if (result.mode === 'default') {
      const local = readHomeCover(archive.user.id)
      if (local.localMode) return
      // 首次接入后端时保留旧版仅存于本机的自定义封面，用户下次保存后再上传。
      if (local.mode === 'custom' && !local.remoteId) return
      const next: HomeCover = { ...local, mode: 'default', sharedWithPartner: false }
      cover.value = next
      try { saveHomeCover(next, archive.user.id) } catch { /* The server remains authoritative. */ }
      return
    }
    const local = readHomeCover(archive.user.id)
    // 同一张服务器封面尊重本机的切换选择；伴侣同步新图片时仍按原有逻辑接收。
    const localMode = !local.remoteId || local.remoteId === result.id ? local.localMode : undefined
    const hasCurrentLocalFile = Boolean(local.imagePath)
      && local.remoteId === result.id
      && !isRemoteCoverPath(local.imagePath)
      && !failedCoverPaths.has(local.imagePath)
    if (hasCurrentLocalFile) {
      // 同一张封面只更新服务器元数据，不更换 image src，避免回首页时重复下载和闪烁。
      const next = createRemoteHomeCover(result, local.imagePath, local)
      next.mode = localMode || 'custom'
      next.localMode = localMode
      cover.value = next
      try { saveHomeCover(next, archive.user.id) } catch { /* Keep the cached cover in memory. */ }
      return
    }

    // 新封面先在后台下载并保存；下载完成前继续显示当前画面，不把 src 提前切成远程地址。
    const cachedPath = await cacheRemoteCover(result.url)
    if (!isCurrent()) return
    const preserveEditorState = local.remoteId === result.id ? local : undefined
    const next = createRemoteHomeCover(result, cachedPath, preserveEditorState)
    next.mode = localMode || 'custom'
    next.localMode = localMode
    cover.value = next
    try { saveHomeCover(next, archive.user.id) } catch { /* Keep the fresh server cover in memory. */ }
  } catch {
    // 封面失败不阻塞首页其余内容，继续使用本机最近一次可用封面。
  }
}

const refresh = async () => {
  // Refresh the date when returning after midnight, without a continuously running timer.
  const now = new Date()
  today.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const currentRequest = ++requestId
  const revision = coverRevision
  const userId = archive.user.id
  contextError.value = false
  if (!archive.user.isLoggedIn) {
    archive.setCurrentRelationship({ active: false, relationship: null })
    anniversaries.reset()
    messages.reset()
    contextLoading.value = false
    return
  }
  contextLoading.value = true
  void anniversaries.loadNearest(userId, true)
  void things.reload()
  void messages.load()
  try {
    const result = await getCurrentRelationship()
    if (currentRequest !== requestId || !archive.user.isLoggedIn || archive.user.id !== userId) return
    archive.setCurrentRelationship(result)
    if (result.active && result.relationship?.partner) {
      await loadRelationshipCover(currentRequest, revision, userId)
    }
  } catch (error) {
    if (currentRequest !== requestId || archive.user.id !== userId) return
    if (error instanceof ApiError && error.statusCode === 401) {
      archive.logout()
      anniversaries.reset()
      messages.reset()
    } else contextError.value = true
  } finally {
    if (currentRequest === requestId) contextLoading.value = false
  }
}
onMounted(refresh)
onUnmounted(() => { requestId += 1; coverRevision += 1 })

const openDiary = () => uni.navigateTo({ url: '/pages/diary/index' })
const openThings = () => uni.navigateTo({ url: '/pages/little-things/index' })
const openMessages = () => {
  if (messages.error && archive.user.isLoggedIn) { void messages.load(); return }
  uni.navigateTo({ url: '/pages/reactions/index' })
}
const openDuration = () => {
  if (contextLoading.value) return
  if (contextError.value) { void refresh(); return }
  if (relationship.value) uni.navigateTo({ url: '/pages/together-day/edit' })
  else if (counter.value) uni.navigateTo({ url: `/pages/anniversary/edit?id=${counter.value.id}` })
  else uni.navigateTo({ url: '/pages/binding/index' })
}
const openAnniversary = () => {
  if (anniversaries.nearestError && archive.user.isLoggedIn) {
    void anniversaries.loadNearest(archive.user.id, true)
    return
  }
  if (nearest.value) uni.navigateTo({ url: `/pages/anniversary/edit?id=${nearest.value.id}` })
  else uni.switchTab({ url: '/pages/anniversary/index' })
}
const changeCover = () => {
  shareCoverWithPartner.value = Boolean(relationship.value && cover.value.sharedWithPartner)
  coverPickerVisible.value = true
}
const useDefaultCover = () => {
  if (savingCover.value) return
  coverRevision += 1
  // 只切换本机显示；不调用旧版 DELETE 接口，避免服务端删除已上传的图片。
  const next: HomeCover = { ...cover.value, mode: 'default', localMode: 'default' }
  cover.value = next
  coverPickerVisible.value = false
  try { saveHomeCover(next, archive.user.id) }
  catch { uni.showToast({ title: '已恢复默认封面，暂未保存到本机', icon: 'none' }) }
}
const openCoverEditor = () => {
  if (savingCover.value) return
  coverPickerVisible.value = false
  coverEditorVisible.value = true
}
const editorCover = computed<HomeCover>(() => cover.value.imagePath
  ? { ...cover.value, mode: 'custom' }
  : createDefaultHomeCover())
const useCustomCover = () => {
  if (savingCover.value) return
  if (!cover.value.imagePath || cover.value.mode === 'custom') {
    openCoverEditor()
    return
  }
  coverRevision += 1
  try {
    const next: HomeCover = { ...cover.value, mode: 'custom', localMode: 'custom' }
    cover.value = next
    saveHomeCover(next, archive.user.id)
    coverPickerVisible.value = false
  } catch (error) {
    uni.showToast({ title: error instanceof Error ? error.message : '封面切换失败，请重试', icon: 'none' })
  }
}
const saveCustomCover = async (next: HomeCover) => {
  if (savingCover.value) return
  savingCover.value = true
  coverRevision += 1
  coverEditorVisible.value = false
  await Promise.resolve()
  uni.showLoading({ title: '正在上传封面', mask: true })
  try {
    let saved = { ...next, localMode: undefined, sharedWithPartner: false }
    if (relationship.value) {
      const result = await uploadRelationshipCover(next.imagePath, shareCoverWithPartner.value)
      if (result.mode !== 'custom') throw new Error('封面上传响应异常')
      saved = {
        ...next,
        localMode: undefined,
        // 上传后继续使用已经持久化的本地裁剪图，服务器地址仅用于跨设备同步。
        imagePath: next.imagePath,
        remoteUrl: result.url,
        remoteId: result.id,
        sharedWithPartner: result.sharedWithPartner,
      }
    }
    cover.value = saved
    saveHomeCover(saved, archive.user.id)
    uni.hideLoading()
    uni.showToast({
      title: saved.sharedWithPartner ? '封面已同步，已提醒伴侣' : '封面已更新',
      icon: 'success',
    })
  } catch (error) {
    uni.hideLoading()
    coverPickerVisible.value = true
    uni.showToast({ title: error instanceof Error ? error.message : '封面上传失败', icon: 'none' })
  } finally {
    savingCover.value = false
  }
}
const handleShareCoverChange = (event: Event) => {
  shareCoverWithPartner.value = (event as unknown as { detail: { value: boolean } }).detail.value
}
const handleCustomCoverError = async (imagePath: string) => {
  if (cover.value.mode !== 'custom' || cover.value.imagePath !== imagePath) return
  failedCoverPaths.add(imagePath)
  if (coverRepairing.value || savingCover.value || !archive.user.isLoggedIn || !relationship.value) return
  coverRepairing.value = true
  const failedCover = cover.value
  const revision = coverRevision
  const userId = archive.user.id
  const isCurrent = () => revision === coverRevision && !savingCover.value
    && archive.user.isLoggedIn && archive.user.id === userId && cover.value.imagePath === imagePath
  try {
    const result = await getRelationshipCover()
    if (!isCurrent() || result.mode !== 'custom') return
    const cachedPath = await cacheRemoteCover(result.url)
    if (!isCurrent()) return
    const repaired = createRemoteHomeCover(result, cachedPath, result.id === failedCover.remoteId ? failedCover : undefined)
    if (result.id === failedCover.remoteId) repaired.localMode = failedCover.localMode
    cover.value = repaired
    saveHomeCover(repaired, archive.user.id)
  } catch {
    // 加载失败时保留上一张已显示的封面，下次回首页会再次校准。
  } finally {
    coverRepairing.value = false
  }
}
defineExpose({ refresh, openCoverPicker: changeCover })
</script>

<template>
  <view class="personal-home" :class="{ 'personal-home--custom': displayedCoverMode === 'custom' }" :style="{ paddingTop: `${topInset}px` }">
    <view class="cover-scene" aria-hidden="true">
      <HomeCoverBackground
        :cover="cover"
        @displayed="displayedCoverMode = $event"
        @error="handleCustomCoverError"
      />
    </view>
    <view class="personal-hero">
      <view class="couple-avatars" role="button" aria-label="查看伴侣绑定" hover-class="home-pressed" @tap="openDuration">
        <view class="couple-avatar">
          <image v-if="archive.user.isLoggedIn && archive.user.avatarUrl" :src="archive.user.avatarUrl" mode="aspectFill" />
          <text v-else>{{ archive.user.isLoggedIn ? archive.user.initial : '我' }}</text>
        </view>
        <view v-if="relationship" class="couple-heart"><image src="/static/icons/couple-heart.svg" mode="aspectFit" /></view>
        <view v-if="relationship" class="couple-avatar couple-avatar--partner">
          <image v-if="relationship.partnerAvatarUrl" :src="relationship.partnerAvatarUrl" mode="aspectFill" />
          <text v-else>{{ relationship.partnerInitial }}</text>
        </view>
      </view>
      <text class="couple-names">{{ names }}</text>
      <view class="duration" role="button" aria-label="查看或设置记录的日子" hover-class="home-pressed" @tap="openDuration">
        <view class="duration__content">
          <text class="duration__label">{{ durationLabel }}</text>
          <view v-if="duration" class="duration__numbers">
            <view v-if="duration.years" class="duration__part"><text class="duration__number">{{ duration.years }}</text><text>年</text></view>
            <view v-if="duration.months" class="duration__part"><text class="duration__number">{{ duration.months }}</text><text>月</text></view>
            <view class="duration__part"><text class="duration__number">{{ duration.days }}</text><text>天</text></view>
          </view>
          <text v-else class="duration__empty">{{ contextError ? '轻点重试，找回相伴的日子' : contextLoading ? '正在打开我们的日子…' : relationship ? '记下开始的那一天' : '今天的你，也值得被珍藏' }}</text>
          <text v-if="duration" class="duration__note">{{ relationship ? '相伴' : '记录' }}的第 {{ duration.totalDays }} 天</text>
          <text v-else class="duration__note">{{ relationship ? '轻点设置在一起的日子' : '可以独自记录，也可以邀请 TA 加入' }}</text>
        </view>
      </view>
      <text class="hero-quote">今天，也值得被好好收藏</text>
    </view>

    <view class="personal-panels">
      <view class="message-strip" role="button" aria-label="打开消息" hover-class="home-pressed" @tap="openMessages">
        <AppIcon name="comment" :size="23" />
        <text class="message-strip__title">消息</text>
        <text class="message-strip__summary" :class="{ 'message-strip__summary--unread': archive.user.isLoggedIn && messages.unreadCount > 0 }">{{ messageCaption }}</text>
        <AppIcon name="chevron" :size="14" />
      </view>

      <view class="feature-entries">
        <view v-if="isShow" class="feature-entry" role="button" aria-label="打开心情日记" hover-class="home-pressed" @tap="openDiary">
          <view class="feature-entry__icon"><AppIcon name="document" :size="25" /></view>
          <view class="feature-entry__copy"><text class="feature-entry__title">心情日记</text><text class="feature-entry__caption">收藏彼此的心情</text></view>
          <AppIcon name="chevron" :size="11" />
        </view>
        <view class="feature-entry" role="button" aria-label="打开一起做的小事" hover-class="home-pressed" @tap="openThings">
          <view class="feature-entry__icon"><AppIcon name="little-things" :size="27" /></view>
          <view class="feature-entry__copy"><text class="feature-entry__title">一起做的小事</text><text class="feature-entry__caption">{{ thingsCaption }}</text></view>
          <AppIcon name="chevron" :size="11" />
        </view>
      </view>

      <view class="personal-work-break-slot">
        <HomeWorkBreakEntry :counts="workBreakCounts" compact />
      </view>
      <view class="nearest-day" role="button" aria-label="查看重要日子" hover-class="home-pressed" @tap="openAnniversary">
        <view class="nearest-day__icon"><AppIcon name="calendar" :size="23" /></view>
        <view v-if="anniversaries.nearestLoading && !anniversaries.nearestLoaded && archive.user.isLoggedIn" class="nearest-day__loading" aria-label="正在加载重要日子">
          <text class="nearest-day__skeleton nearest-day__skeleton--title" />
          <text class="nearest-day__skeleton nearest-day__skeleton--meta" />
        </view>
        <view v-else class="nearest-day__copy">
          <text class="nearest-day__title">{{ nearest?.title || (anniversaries.nearestError && archive.user.isLoggedIn ? '重要日子暂未加载' : '收藏一个重要日子') }}</text>
          <text class="nearest-day__meta">{{ nearestMeta }}</text>
        </view>
        <view class="nearest-day__aside">
          <text class="nearest-day__status">{{ nearestStatus }}</text>
          <AppIcon name="chevron" :size="12" />
        </view>
      </view>
    </view>

    <view v-if="coverPickerVisible" class="cover-picker-mask" @touchmove.stop.prevent @tap="coverPickerVisible = false">
      <view class="cover-picker" @tap.stop>
        <view class="cover-picker__handle" />
        <text class="cover-picker__title">选择首页封面</text>
        <text class="cover-picker__subtitle">默认晚霞，或放上一张属于你们的照片</text>
        <view v-if="relationship" class="cover-share-setting">
          <view class="cover-share-setting__copy">
            <text class="cover-share-setting__title">上传时也同步给伴侣</text>
            <text class="cover-share-setting__desc">保存上传时同步并提醒 TA；切换已有封面仅对本机生效</text>
          </view>
          <switch
            class="cover-share-setting__switch"
            color="#cd7868"
            :checked="shareCoverWithPartner"
            :disabled="savingCover"
            @change="handleShareCoverChange"
          />
        </view>
        <view class="cover-picker__options">
          <view class="cover-option" :class="{ 'cover-option--active': cover.mode === 'default' }" role="button" hover-class="home-pressed" @tap="useDefaultCover">
            <image class="cover-option__preview" src="/static/home/sunset-cover.jpg" mode="aspectFill" />
            <view class="cover-option__meta"><text class="cover-option__name">海边晚霞</text><text class="cover-option__copy">默认封面</text></view>
            <view v-if="cover.mode === 'default'" class="cover-option__check"><AppIcon name="check" :size="14" /></view>
          </view>
          <view class="cover-option" :class="{ 'cover-option--active': cover.mode === 'custom' }" role="button" hover-class="home-pressed" @tap="useCustomCover">
            <image v-if="cover.imagePath" class="cover-option__preview" :src="cover.imagePath" mode="aspectFill" />
            <view v-else class="cover-option__preview cover-option__preview--add"><AppIcon name="plus" :size="27" /></view>
            <view class="cover-option__meta">
              <text class="cover-option__name">自定义图片</text>
              <text class="cover-option__copy">{{ cover.imagePath ? (cover.mode === 'custom' ? '正在使用' : '已保留，点击使用') : '添加自己的照片' }}</text>
              <view v-if="cover.imagePath" class="cover-option__edit" role="button" hover-class="home-pressed" @tap.stop="openCoverEditor">调整或更换</view>
            </view>
            <view v-if="cover.mode === 'custom'" class="cover-option__check"><AppIcon name="check" :size="14" /></view>
          </view>
        </view>
      </view>
    </view>
    <HomeCoverEditor v-if="coverEditorVisible" :initial-cover="editorCover" @close="coverEditorVisible = false" @save="saveCustomCover" />
  </view>
</template>

<style scoped lang="scss">
.personal-home { position: relative; display: flex; height: 100%; min-height: 0; flex-direction: column; padding-bottom: calc(168rpx + env(safe-area-inset-bottom)); overflow: hidden; background: #fbf4ee; color: #533d35; }
// 保留导航栏 108rpx、加号上凸 36rpx，以及 24rpx 的内容间距。
// 背景随可用屏幕高度缩放，不再用固定高度撑开整页。
.cover-scene { position: absolute; inset: 0 0 calc(452rpx + env(safe-area-inset-bottom)); pointer-events: none; background: linear-gradient(180deg, #f5dcd4, #f7dbbe 65%, #fbf4ee); }
.personal-hero { position: relative; flex: 1; min-height: 0; padding: 42rpx 32rpx 0; text-align: center; }
.couple-avatars { display: flex; align-items: center; justify-content: center; gap: 0; }
.couple-avatar { display: flex; flex: none; width: 100rpx; height: 100rpx; align-items: center; justify-content: center; overflow: hidden; border: 5rpx solid #fff9f4; border-radius: 50%; background: #f0c4ae; color: #744c3f; font-size: 35rpx; font-weight: 600; box-shadow: 0 6rpx 20rpx rgba(127, 87, 66, .08); }
.couple-avatar--partner { background: #d8e3e6; color: #53707d; }
.couple-avatar image { display: block; width: 100%; height: 100%; }
.couple-heart { display: flex; width: 40rpx; height: 40rpx; margin: 0 -1rpx; align-items: center; justify-content: center; }
.couple-heart image { display: block; width: 100%; height: 100%; }
.couple-names { display: block; max-width: 100%; margin-top: 8rpx; overflow: hidden; font-size: 29rpx; font-weight: 600; white-space: nowrap; text-overflow: ellipsis; }
.duration { position: relative; width: 100%; min-height: 174rpx; margin: 10rpx auto 0; }
.duration::before { position: absolute; z-index: 0; top: 50%; left: 50%; display: none; width: 540rpx; height: 210rpx; border-radius: 50%; background: radial-gradient(ellipse, rgba(255, 251, 247, .66), rgba(255, 249, 244, .3) 58%, transparent 78%); content: ''; transform: translate(-50%, -50%); }
.duration__content { position: relative; z-index: 2; display: flex; min-height: 174rpx; flex-direction: column; justify-content: center; }
.duration__label { display: block; overflow: hidden; font-size: 26rpx; line-height: 1.25; white-space: nowrap; text-overflow: ellipsis; }
.duration__numbers { display: flex; min-height: 88rpx; gap: 8rpx; align-items: baseline; justify-content: center; }
.duration__part { display: flex; gap: 4rpx; align-items: baseline; font-size: 25rpx; }
.duration__number { color: #b75e4b; font-size: 78rpx; font-weight: 750; line-height: 1.12; font-variant-numeric: tabular-nums; }
.duration__note { display: block; margin-top: 0; color: #73574c; font-size: 23rpx; line-height: 1.25; }
.duration__empty { display: flex; min-height: 100rpx; align-items: center; justify-content: center; color: #a25c4e; font-size: 33rpx; font-weight: 650; }
.hero-quote { display: block; margin-top: 6rpx; font-size: 25rpx; color: #795c4f; letter-spacing: 2rpx; }
.personal-home--custom .duration::before { display: block; }
.personal-home--custom .couple-names, .personal-home--custom .duration__content, .personal-home--custom .hero-quote { text-shadow: 0 1rpx 5rpx rgba(255, 252, 249, .98), 0 0 16rpx rgba(255, 249, 244, .9); }
.personal-panels { position: relative; flex: none; padding: 0 26rpx; }
.message-strip { display: flex; height: 76rpx; gap: 16rpx; padding: 0 24rpx; align-items: center; border: 1rpx solid rgba(222, 198, 182, .55); border-radius: 25rpx; background: rgba(255, 252, 248, .94); color: #a86f60; }
.message-strip__title { flex: none; color: #634a3f; font-size: 26rpx; }
.message-strip__summary { flex: 1; min-width: 0; overflow: hidden; color: #8a7367; font-size: 22rpx; text-overflow: ellipsis; white-space: nowrap; }
.message-strip__summary--unread { color: #ab594c; font-weight: 600; }
.feature-entries { display: flex; margin-top: 18rpx; padding: 20rpx 0; border: 1rpx solid #eee1d8; border-radius: 28rpx; background: #fffcfa; box-shadow: 0 7rpx 30rpx rgba(130, 90, 67, .035); }
.feature-entry { display: flex; flex: 1; min-width: 0; min-height: 78rpx; gap: 12rpx; padding: 0 18rpx; align-items: center; color: #a88171; }
.feature-entry + .feature-entry { border-left: 1rpx solid #ecdfd5; }
.feature-entry__icon { display: flex; flex: none; align-items: center; justify-content: center; color: #bc7666; }
.feature-entry__copy { flex: 1; min-width: 0; }
.feature-entry__title, .feature-entry__caption { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.feature-entry__title { color: #60483e; font-size: 25rpx; font-weight: 650; }
.feature-entry__caption { margin-top: 5rpx; color: #8b7467; font-size: 19rpx; }
.personal-work-break-slot { margin-top: 14rpx; }
.nearest-day { display: flex; min-height: 104rpx; gap: 15rpx; margin-top: 14rpx; padding: 14rpx 17rpx; align-items: center; border: 1rpx solid rgba(229, 207, 195, .82); border-radius: 26rpx; background: rgba(255, 252, 249, .96); color: #a77666; box-shadow: 0 7rpx 25rpx rgba(112, 74, 56, .045); box-sizing: border-box; }
.nearest-day__icon { display: flex; width: 62rpx; height: 62rpx; flex: none; align-items: center; justify-content: center; border-radius: 20rpx; background: linear-gradient(145deg, #fcece4, #f8ddd1); color: #af6858; }
.nearest-day__copy, .nearest-day__loading { flex: 1; min-width: 0; }
.nearest-day__title, .nearest-day__meta { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nearest-day__title { color: #5f463c; font-size: 25rpx; font-weight: 650; line-height: 1.3; }
.nearest-day__meta { margin-top: 6rpx; color: #927a6f; font-size: 19rpx; line-height: 1.25; }
.nearest-day__aside { display: flex; gap: 7rpx; flex: none; align-items: center; }
.nearest-day__status { display: block; max-width: 180rpx; overflow: hidden; padding: 9rpx 13rpx; border-radius: 999rpx; background: #fae9e1; color: #aa5f50; font-size: 20rpx; font-weight: 650; line-height: 1; text-overflow: ellipsis; white-space: nowrap; }
.nearest-day__skeleton { display: block; border-radius: 8rpx; background: #eadfd5; }
.nearest-day__skeleton--title { width: 68%; height: 24rpx; }
.nearest-day__skeleton--meta { width: 48%; height: 18rpx; margin-top: 9rpx; }
.cover-picker-mask { position: fixed; inset: 0; z-index: 1090; display: flex; padding-bottom: calc(108rpx + env(safe-area-inset-bottom)); align-items: flex-end; background: rgba(55, 39, 34, .42); box-sizing: border-box; }
.cover-picker { width: 100%; padding: 16rpx 30rpx 30rpx; border-radius: 36rpx 36rpx 0 0; background: #fffaf7; box-shadow: 0 -14rpx 42rpx rgba(88, 58, 46, .1); }
.cover-picker__handle { width: 72rpx; height: 8rpx; margin: 0 auto 24rpx; border-radius: 8rpx; background: #e4d5cd; }
.cover-picker__title, .cover-picker__subtitle { display: block; }
.cover-picker__title { color: #4f3c35; font-size: 32rpx; font-weight: 650; }
.cover-picker__subtitle { margin-top: 8rpx; color: #9a8276; font-size: 22rpx; }
.cover-share-setting { display: flex; min-height: 94rpx; gap: 24rpx; margin-top: 24rpx; padding: 12rpx 18rpx; align-items: center; border: 1rpx solid #eadbd2; border-radius: 24rpx; background: #fff; }
.cover-share-setting__copy { flex: 1; min-width: 0; }
.cover-share-setting__title, .cover-share-setting__desc { display: block; }
.cover-share-setting__title { color: #60483e; font-size: 25rpx; font-weight: 600; line-height: 1.4; }
.cover-share-setting__desc { margin-top: 5rpx; color: #9a8276; font-size: 19rpx; line-height: 1.45; }
.cover-share-setting__switch { flex: none; transform: scale(.82); transform-origin: right center; }
.cover-picker__options { display: flex; gap: 18rpx; margin-top: 26rpx; }
.cover-option { position: relative; flex: 1; min-width: 0; overflow: hidden; border: 2rpx solid transparent; border-radius: 26rpx; background: #fff; box-shadow: 0 8rpx 26rpx rgba(111, 75, 58, .07); }
.cover-option--active { border-color: #d68a78; }
.cover-option__preview { display: flex; width: 100%; height: 210rpx; align-items: center; justify-content: center; background: #f8e9e0; color: #b66f60; }
.cover-option__preview--add { border-bottom: 1rpx dashed #e8c9bc; }
.cover-option__meta { display: block; padding: 20rpx 22rpx 22rpx; }
.cover-option__name, .cover-option__copy { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cover-option__name { color: #60483e; font-size: 26rpx; font-weight: 600; }
.cover-option__copy { margin-top: 7rpx; color: #9a8276; font-size: 20rpx; }
.cover-option__edit { display: flex; min-height: 60rpx; margin-top: 8rpx; align-items: center; color: #b66f60; font-size: 22rpx; }
.cover-option__check { position: absolute; top: 14rpx; right: 14rpx; display: flex; width: 40rpx; height: 40rpx; align-items: center; justify-content: center; border-radius: 50%; background: #cd7868; color: #fff; }
.home-pressed { opacity: .65; }
[role='button'] { cursor: pointer; }
[role='button']:focus-visible { outline: 2px solid #a86b5a; outline-offset: 3px; }
@media (max-width: 350px) {
  .feature-entry { gap: 8rpx; padding: 0 12rpx; }
  .feature-entry__title { font-size: 23rpx; }
}
@media (max-height: 720px) {
  .personal-hero { padding-top: 22rpx; }
  .couple-avatar { width: 80rpx; height: 80rpx; font-size: 29rpx; }
  .couple-names { margin-top: 6rpx; font-size: 27rpx; }
  .duration { min-height: 150rpx; margin-top: 8rpx; }
  .duration__content { min-height: 150rpx; }
  .duration__numbers { min-height: 78rpx; }
  .duration__number { font-size: 68rpx; }
  .duration__empty { min-height: 86rpx; font-size: 29rpx; }
  .duration__note { margin-top: 0; font-size: 21rpx; }
  .hero-quote { margin-top: 4rpx; font-size: 22rpx; }
  .nearest-day { min-height: 94rpx; margin-top: 10rpx; padding-top: 10rpx; padding-bottom: 10rpx; }
}
</style>
