<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { onHide, onShow, onUnload } from '@dcloudio/uni-app'
import { getPartnerWorkBreakToday, type PartnerWorkBreakToday } from '@/api/work-breaks'
import { useWorkBreaksStore } from '@/stores/work-breaks'
import { todayString } from '@/utils/date'
import { useAppShare } from '@/utils/share'
import {
  emptyWorkBreakCounts,
  millisecondsUntilWorkBreakDayEnds,
  readSavedWorkBreaks,
  sumWorkBreaks,
  todayWorkBreakInShanghai,
  workBreakActions as actions,
  workBreakIcon as actionIcon,
  workBreaksPath,
  workBreaksStorageKey,
  type BreakAction,
  type BreakKey,
  type DailyBreaks,
} from '@/utils/work-breaks'

useAppShare({
  title: '摸鱼一下｜上班间隙，给自己歇一会儿',
  path: workBreaksPath,
  imageUrl: '/static/icons/work-breaks/resting-fish.png',
})

interface StickerFlight {
  token: number
  order: number
  key: BreakKey
  style?: Record<string, string>
  tray?: { width: number; height: number }
}
interface StickerImpact {
  token: number
  x: number
  y: number
  angle: number
}
interface StickerRect {
  left: number
  top: number
  width: number
  height: number
}

const idleMessage = '上班间隙，留一点时间给自己。'
const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const trayPositions = [
  { x: 49, y: 55, angle: -27, size: 82 },
  { x: 66, y: 64, angle: 37, size: 79 },
  { x: 32, y: 61, angle: -48, size: 83 },
  { x: 63, y: 35, angle: 68, size: 84 },
  { x: 36, y: 33, angle: -96, size: 80 },
  { x: 50, y: 74, angle: 54, size: 76 },
  { x: 26, y: 46, angle: 29, size: 78 },
  { x: 51, y: 26, angle: -52, size: 77 },
  { x: 74, y: 49, angle: 79, size: 74 },
  { x: 43, y: 47, angle: 111, size: 91 },
  { x: 55, y: 61, angle: -41, size: 82 },
  { x: 35, y: 70, angle: 21, size: 73 },
  { x: 68, y: 34, angle: -70, size: 76 },
  { x: 58, y: 72, angle: 48, size: 80 },
  { x: 30, y: 43, angle: -61, size: 78 },
  { x: 71, y: 58, angle: -14, size: 81 },
  { x: 43, y: 30, angle: 19, size: 83 },
  { x: 52, y: 49, angle: 64, size: 92 },
] as const
const layerOffsets = [0, 3, -2, 2, -3] as const

const restoreRecent = (counts: DailyBreaks['counts'], saved: unknown, last: BreakKey | null) => {
  const remaining = { ...counts }
  const recent = Array.isArray(saved) ? [...saved] : last ? [last] : []
  const newestFirst: BreakKey[] = []
  for (const value of recent.reverse()) {
    const action = actions.find(({ key }) => key === value)
    if (action && remaining[action.key] > 0) {
      remaining[action.key] -= 1
      newestFirst.push(action.key)
    }
  }
  if (Array.isArray(saved) && newestFirst.length) return newestFirst.reverse()

  // Versions that only saved counts can recover the visible layer.
  const legacyLayerSize = trayPositions.length + 1
  while (newestFirst.length < legacyLayerSize) {
    const available = actions.filter(({ key }) => remaining[key] > 0)
    if (!available.length) break
    for (const { key } of available.slice(0, legacyLayerSize - newestFirst.length)) {
      remaining[key] -= 1
      newestFirst.push(key)
    }
  }
  return newestFirst.reverse()
}

const readDay = (date: string): DailyBreaks => {
  try {
    const day = readSavedWorkBreaks(date)
    return { ...day, recent: restoreRecent(day.counts, day.recent, day.last) }
  } catch {
    uni.showToast({ title: '暂时无法读取本机记录', icon: 'none' })
    return { date, counts: emptyWorkBreakCounts(), last: null, recent: [] }
  }
}

const workBreaks = useWorkBreaksStore()
const localDay = ref(readDay(todayString()))
const daily = computed<DailyBreaks>(() => {
  if (!workBreaks.userId) return localDay.value
  const data = workBreaks.today
  const recent = data?.actions.map(item => item.actionKey) ?? []
  return {
    date: data?.date ?? todayWorkBreakInShanghai(),
    counts: data?.counts ?? emptyWorkBreakCounts(),
    last: recent[recent.length - 1] ?? null,
    recent,
  }
})
const partnerOpen = ref(false)
const partner = ref<PartnerWorkBreakToday>()
const partnerLoading = ref(false)
const partnerError = ref(false)
const sharingBusy = ref(false)
let partnerRequest = 0
let pageActive = false

const openPartner = async () => {
  const id = workBreaks.userId
  const request = ++partnerRequest
  partnerOpen.value = true
  partnerLoading.value = true
  partnerError.value = false
  partner.value = undefined
  const isCurrent = () => partnerRequest === request && workBreaks.userId === id
  try {
    const result = await getPartnerWorkBreakToday()
    if (isCurrent()) partner.value = result
  } catch {
    if (isCurrent()) partnerError.value = true
  } finally {
    if (isCurrent()) partnerLoading.value = false
  }
}

const closePartner = () => {
  partnerRequest += 1
  partnerOpen.value = false
  partner.value = undefined
}

const toggleSharing = async () => {
  const sharing = workBreaks.today?.sharing
  if (sharingBusy.value || !sharing?.available) return
  sharingBusy.value = true
  try {
    await workBreaks.setSharing(!sharing.enabled)
  } catch {
    uni.showToast({ title: '共享设置保存失败，请重试', icon: 'none' })
  } finally {
    sharingBusy.value = false
  }
}
const undoDialogOpen = ref(false)
const feedback = ref('')
const flights = ref<StickerFlight[]>([])
const impacts = ref<Record<number, StickerImpact>>({})
let nextFlightToken = 0
const flightTimers = new Map<number, ReturnType<typeof setTimeout>>()
const impactTimers = new Map<number, ReturnType<typeof setTimeout>>()

const finishFlight = (token: number) => {
  clearTimeout(flightTimers.get(token))
  flightTimers.delete(token)
  flights.value = flights.value.filter(flight => flight.token !== token)
}

const clearStickerEffects = () => {
  flightTimers.forEach(timer => clearTimeout(timer))
  impactTimers.forEach(timer => clearTimeout(timer))
  flightTimers.clear()
  impactTimers.clear()
  flights.value = []
  impacts.value = {}
}

const message = computed(() => feedback.value || actions.find(action => action.key === daily.value.last)?.feedback || idleMessage)
const total = computed(() => sumWorkBreaks(daily.value.counts))
const flyingOrders = computed(() => new Set(flights.value.map(flight => flight.order)))
const airborneStickers = computed(() => flights.value.filter(flight => flight.style))
const placeStickers = (recent: BreakKey[], count: number) => {
  return recent.map((key, index) => {
    const order = count - recent.length + index + 1
    // Keep each landing spot stable while newer stickers cover the pile.
    const position = trayPositions[(order - 1) % trayPositions.length] ?? trayPositions[0]
    const layer = Math.floor((order - 1) / trayPositions.length)
    const offset = layerOffsets[layer % layerOffsets.length] ?? 0
    return {
      key,
      order,
      ...position,
      x: position.x + offset,
      y: position.y - offset,
      angle: position.angle + offset * 6,
    }
  })
}
const collectedStickers = computed(() => placeStickers(daily.value.recent, total.value))
type PlacedSticker = ReturnType<typeof placeStickers>[number]

const stickerStyle = (sticker: PlacedSticker, impact?: StickerImpact) => ({
  left: `${sticker.x}%`,
  top: `${sticker.y}%`,
  width: `${sticker.size}rpx`,
  height: `${sticker.size}rpx`,
  '--sticker-angle': `${sticker.angle}deg`,
  '--impact-x': `${impact?.x ?? 0}px`,
  '--impact-y': `${impact?.y ?? 0}px`,
  '--impact-angle': `${impact?.angle ?? 0}deg`,
})
const partnerTray = computed(() => {
  if (partner.value?.status !== 'visible') return []
  const keys = restoreRecent(partner.value.counts, undefined, null)
  return placeStickers(keys, keys.length)
    .map(sticker => ({ key: sticker.key, order: sticker.order, style: stickerStyle(sticker) }))
})
const renderedStickers = computed(() => collectedStickers.value.map(sticker => {
  const impact = impacts.value[sticker.order]
  return {
    key: sticker.key,
    renderKey: `${sticker.order}-${impact?.token ?? 0}`,
    inFlight: flyingOrders.value.has(sticker.order),
    bumping: Boolean(impact),
    style: stickerStyle(sticker, impact),
  }
}))
const dateLabel = computed(() => {
  const { date } = daily.value
  const year = Number(date.slice(0, 4))
  const month = Number(date.slice(5, 7))
  const day = Number(date.slice(8, 10))
  const weekday = new Date(year, month - 1, day).getDay()
  return `${month}月${day}日 ${weekdays[weekday]}`
})

const refreshDay = () => {
  const date = todayString()
  if (localDay.value.date === date) return
  localDay.value = readDay(date)
  feedback.value = ''
  clearStickerEffects()
}

const saveDay = (next: DailyBreaks) => {
  try {
    uni.setStorageSync(workBreaksStorageKey, next)
    localDay.value = next
    return true
  } catch {
    uni.showToast({ title: '保存失败，请重试', icon: 'none' })
    return false
  }
}

const landSticker = (token: number) => {
  const flight = flights.value.find(item => item.token === token)
  finishFlight(token)
  if (!flight?.tray) return

  const sticker = collectedStickers.value.find(item => item.order === flight.order)
  if (!sticker) return
  const { width, height } = flight.tray
  const reach = Math.min(width, height) * .4
  const touched = collectedStickers.value
    .slice(-trayPositions.length)
    .filter(item => item.order !== sticker.order && !flyingOrders.value.has(item.order))
    .map(item => {
      const x = (item.x - sticker.x) * width / 100
      const y = (item.y - sticker.y) * height / 100
      return { order: item.order, x, y, distance: Math.hypot(x, y) }
    })
    .filter(item => item.distance < reach)
    .sort((a, b) => a.distance - b.distance || b.order - a.order)
    .slice(0, 4)

  const next = { ...impacts.value, [sticker.order]: { token, x: 0, y: 2, angle: 5 } }
  for (const item of touched) {
    const push = 2 + 4 * (1 - item.distance / reach)
    const angle = item.x < 0 ? -6 : 6
    next[item.order] = {
      token,
      x: item.distance ? item.x / item.distance * push : push,
      y: item.distance ? item.y / item.distance * push : 0,
      angle,
    }
  }
  impacts.value = next
  impactTimers.set(token, setTimeout(() => {
    impactTimers.delete(token)
    const settled = { ...impacts.value }
    for (const order of [sticker.order, ...touched.map(item => item.order)]) {
      if (settled[order]?.token === token) delete settled[order]
    }
    impacts.value = settled
  }, 360))
}

const launchSticker = async (sticker: PlacedSticker) => {
  const { order, key } = sticker
  const token = ++nextFlightToken
  flights.value.push({ order, key, token })
  flightTimers.set(token, setTimeout(() => landSticker(token), 680))

  await nextTick()
  const query = uni.createSelectorQuery()
  query.select(`.break-action--${key} .break-action__art`).boundingClientRect()
  query.select('.break-summary__stage').boundingClientRect()
  query.exec(([source, stage]: [StickerRect | null, StickerRect | null]) => {
    const flight = flights.value.find(item => item.token === token)
    if (!flight) return
    if (!source?.width || !stage?.width || !stage.height) {
      finishFlight(token)
      return
    }

    const size = source.width * sticker.size / 70
    const startX = source.left + source.width / 2
    const startY = source.top + source.height / 2
    const dx = stage.left + stage.width * sticker.x / 100 - startX
    const dy = stage.top + stage.height * sticker.y / 100 - startY
    flight.tray = { width: stage.width, height: stage.height }
    flight.style = {
      left: `${startX - size / 2}px`,
      top: `${startY - size / 2}px`,
      width: `${size}px`,
      height: `${size}px`,
      '--flight-x': `${dx}px`,
      '--flight-y': `${dy}px`,
      '--flight-crest-x': `${dx * .83}px`,
      '--flight-crest-y': `${Math.min(-32, dy - 34)}px`,
      '--flight-angle': `${sticker.angle}deg`,
    }
  })
}

const animateBreak = (action: BreakAction, order: number) => {
  feedback.value = `${action.feedback} ＋\u20601`
  const sticker = collectedStickers.value.find(item => item.order === order)
  if (sticker) void launchSticker(sticker)
}

const addBreak = async (action: BreakAction) => {
  const owner = workBreaks.userId
  const { key } = action
  if (owner) {
    try {
      const order = await workBreaks.record(key)
      if (order && pageActive && owner === workBreaks.userId) animateBreak(action, order)
    } catch {
      if (pageActive && owner === workBreaks.userId) uni.showToast({ title: '记录未能确认，请刷新后查看', icon: 'none' })
    }
    return
  }
  refreshDay()
  const counts = { ...daily.value.counts, [key]: daily.value.counts[key] + 1 }
  const recent = [...daily.value.recent, key]
  if (saveDay({ date: daily.value.date, counts, last: key, recent })) {
    animateBreak(action, total.value)
  }
}

const closeUndoDialog = () => { undoDialogOpen.value = false }

let midnightTimer: ReturnType<typeof setTimeout> | undefined
const stopMidnightTimer = () => { clearTimeout(midnightTimer) }
const refreshAndSchedule = () => {
  const useServerDate = Boolean(workBreaks.userId)
  if (useServerDate) {
    void workBreaks.refresh().catch(() => {
      if (pageActive) uni.showToast({ title: '暂时无法读取今日记录', icon: 'none' })
    })
  } else refreshDay()
  stopMidnightTimer()
  midnightTimer = setTimeout(refreshAndSchedule, millisecondsUntilWorkBreakDayEnds(useServerDate))
}

const stopPageTimers = () => {
  pageActive = false
  stopMidnightTimer()
  clearStickerEffects()
  closeUndoDialog()
  closePartner()
}

onShow(() => {
  pageActive = true
  feedback.value = ''
  refreshAndSchedule()
})
onHide(stopPageTimers)
onUnload(stopPageTimers)
</script>

<template>
  <view class="break-page">
    <view class="break-summary">
      <view class="break-summary__body">
        <view class="break-summary__copy">
          <text class="break-summary__title">今日小赚</text>
          <view class="break-total"><text class="break-total__number">{{ total }}</text><text>次小歇</text></view>
          <text class="break-message" role="status" aria-live="polite">{{ message }}</text>
        </view>
        <view
          class="break-summary__stage"
          :class="collectedStickers.length ? 'break-summary__tray' : 'break-summary__pool'"
          aria-hidden="true"
        >
          <image v-if="!collectedStickers.length" class="break-summary__fish" src="/static/icons/work-breaks/resting-fish.png" mode="aspectFit" />
          <image
            v-for="item in renderedStickers"
            :key="item.renderKey"
            class="break-summary__sticker"
            :class="{ 'break-summary__sticker--in-flight': item.inFlight, 'break-summary__sticker--bump': item.bumping }"
            :style="item.style"
            :src="actionIcon(item.key)"
            mode="aspectFit"
          />
        </view>
      </view>
    </view>

    <view class="break-heading">
      <text>记一笔</text>
      <text class="break-date">{{ dateLabel }}</text>
      <view v-if="daily.last" class="break-undo" role="button" hover-class="break-pressed" @tap="undoDialogOpen = true">撤销上次</view>
    </view>
    <view class="break-grid">
      <view
        v-for="action in actions"
        :key="action.key"
        class="break-action"
        :class="'break-action--' + action.key"
        role="button"
        :aria-label="`${action.title}，今天 ${daily.counts[action.key]} ${action.unit}，点按增加一次`"
        hover-class="break-action--pressed"
        @tap="addBreak(action)"
      >
        <view class="break-action__icon" aria-hidden="true">
          <image class="break-action__art" :src="actionIcon(action.key)" mode="aspectFit" />
        </view>
        <text class="break-count"><text class="break-count__number">{{ daily.counts[action.key] }}</text> {{ action.unit }}</text>
        <text class="break-action__title">{{ action.title }}</text>
        <text class="break-action__plus" aria-hidden="true">+</text>
        <text class="break-action__examples">{{ action.examples }}</text>
      </view>
    </view>
    <view
      v-if="workBreaks.userId"
      class="break-partner-entry"
      role="button"
      hover-class="break-pressed"
      @tap="openPartner"
    >
      <text>看看 TA 的</text>
      <text class="break-partner-entry__arrow" aria-hidden="true">›</text>
    </view>
    <image
      v-for="flight in airborneStickers"
      :key="flight.token"
      class="break-sticker-flight"
      :src="actionIcon(flight.key)"
      :style="flight.style"
      mode="aspectFit"
      aria-hidden="true"
      @animationend="landSticker(flight.token)"
    />
    <template v-if="workBreaks.userId && partnerOpen">
      <view class="break-partner-mask" @tap="closePartner" @touchmove.stop.prevent />
      <view class="break-partner-sheet" role="dialog" aria-label="TA 今天的小歇">
        <view class="break-partner-sheet__head">
          <text>TA 今天的小歇</text>
          <view class="break-partner-sheet__close" role="button" hover-class="break-pressed" @tap="closePartner">关闭</view>
        </view>
        <scroll-view
          class="break-partner-sheet__body"
          :class="{ 'break-partner-sheet__body--expanded': partner?.status === 'visible' }"
          scroll-y
        >
          <view class="break-partner-sheet__inner">
            <template v-if="partner?.status === 'visible'">
            <view class="break-summary break-partner-sheet__summary">
              <view class="break-summary__body">
                <view class="break-summary__copy">
                  <view class="break-total"><text class="break-total__number">{{ partner.total }}</text><text>次小歇</text></view>
                </view>
                <view class="break-summary__stage" :class="partnerTray.length ? 'break-summary__tray' : 'break-summary__pool'" aria-hidden="true">
                  <image v-if="!partnerTray.length" class="break-summary__fish" src="/static/icons/work-breaks/resting-fish.png" mode="aspectFit" />
                  <image
                    v-for="item in partnerTray"
                    :key="item.order"
                    class="break-summary__sticker"
                    :style="item.style"
                    :src="actionIcon(item.key)"
                    mode="aspectFit"
                  />
                </view>
              </view>
            </view>
            <view class="break-partner-details">
              <view v-for="action in actions" :key="action.key" class="break-partner-detail">
                <image :src="actionIcon(action.key)" mode="aspectFit" aria-hidden="true" />
                <text class="break-partner-detail__title">{{ action.title }}</text>
                <text class="break-partner-detail__count">{{ partner.counts[action.key] }} {{ action.unit }}</text>
              </view>
            </view>
            </template>
            <view v-else class="break-partner-status" role="status">
              <text v-if="partnerLoading">正在查看 TA 的小歇…</text>
              <text v-else-if="partnerError" class="break-sharing__button" @tap="openPartner">加载失败，点此重试</text>
              <text v-else-if="partner?.status === 'unbound'">绑定伴侣后，双方默认共享今日小歇。</text>
              <text v-else>TA 暂未共享小歇。</text>
            </view>
            <view v-if="workBreaks.today?.sharing.available" class="break-sharing">
              <view>
                <text class="break-sharing__title">共享我的小歇</text>
                <text class="break-sharing__description">
                  {{ workBreaks.today.sharing.enabled ? 'TA 可以看到你共享的今日次数。' : '开启后，TA 可以看到你之后新增的今日次数。' }}
                </text>
              </view>
              <button class="break-sharing__button" size="mini" :disabled="sharingBusy" @tap="toggleSharing">
                {{ workBreaks.today.sharing.enabled ? '关闭共享' : '开启共享' }}
              </button>
            </view>
          </view>
        </scroll-view>
      </view>
    </template>
    <view v-if="undoDialogOpen" class="break-undo-overlay" @tap="closeUndoDialog" @touchmove.stop.prevent>
      <view class="break-undo-dialog" role="dialog" aria-label="撤销？这条鱼已经摸到了！" @tap.stop>
        <view class="break-undo-dialog__close" role="button" aria-label="关闭" hover-class="break-pressed" @tap="closeUndoDialog">×</view>
        <view class="break-undo-dialog__pool" aria-hidden="true">
          <image src="/static/icons/work-breaks/resting-fish.png" mode="aspectFit" />
        </view>
        <text class="break-undo-dialog__title">撤销？这条鱼已经摸到了！</text>
        <view class="break-undo-dialog__message">
          <text>喝口水，伸个懒腰。</text>
          <text>做到就是赚到，Just do it！</text>
        </view>
        <view class="break-undo-dialog__confirm" role="button" hover-class="break-pressed" @tap="closeUndoDialog">这就去摸鱼</view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.break-page { min-height: 100vh; padding: 20rpx 28rpx calc(36rpx + env(safe-area-inset-bottom)); background: #edf3ef; color: #172c28; }
.break-summary {
  padding: 30rpx 24rpx 30rpx 32rpx;
  overflow: hidden;
  border: 1rpx solid #dbdfcc;
  border-radius: 32rpx;
  background:
    radial-gradient(ellipse at 88% 56%, #dde9d4 0%, #dde9d400 64%),
    #faf3e4;
  color: #244a3c;
}
.break-summary__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 46%;
  gap: 10rpx;
  align-items: center;
}
.break-summary__title, .break-message { display: block; }
.break-summary__title { color: #416050; font-size: 27rpx; font-weight: 680; }
.break-total { display: flex; min-width: 0; flex-wrap: wrap; align-items: baseline; gap: 0 10rpx; margin-top: 4rpx; color: #416050; font-size: 25rpx; }
.break-total__number { color: #244a3c; font-size: 94rpx; font-weight: 760; line-height: 1.02; letter-spacing: -.055em; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.break-message { margin-top: 14rpx; color: #4b6455; font-size: 24rpx; line-height: 1.5; }
.break-partner-entry {
  display: flex;
  min-height: 76rpx;
  margin-top: 10rpx;
  align-items: center;
  justify-content: center;
  gap: 10rpx;
  color: #49675a;
  font-size: 25rpx;
}
.break-partner-entry__arrow { font-size: 33rpx; line-height: 1; }
.break-partner-mask { position: fixed; z-index: 30; inset: 0; background: #1c362c66; }
.break-partner-sheet {
  position: fixed;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 31;
  padding-bottom: env(safe-area-inset-bottom);
  border-radius: 36rpx 36rpx 0 0;
  background: #f8faf5;
  box-shadow: 0 -8rpx 32rpx #203e2f24;
}
.break-partner-sheet__head {
  display: flex;
  padding: 20rpx 28rpx 12rpx;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  font-size: 32rpx;
  font-weight: 700;
}
.break-partner-sheet__close {
  padding: 13rpx 19rpx;
  border-radius: 30rpx;
  background: #e9f0e8;
  color: #416050;
  font-size: 24rpx;
  font-weight: 600;
}
.break-partner-sheet__body { height: min(330rpx, 65vh); }
.break-partner-sheet__body--expanded {
  height: min(820rpx, calc(100vh - 116rpx - env(safe-area-inset-bottom)));
}
.break-partner-sheet__inner { padding: 0 28rpx 22rpx; }
.break-partner-sheet__summary { padding: 14rpx 24rpx 14rpx 27rpx; }
.break-partner-status { padding: 36rpx 8rpx; color: #416050; font-size: 26rpx; }
.break-sharing {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14rpx;
  margin-top: 18rpx;
  padding: 18rpx;
  border-radius: 18rpx;
  background: #e9f0e8;
}
.break-sharing__title { display: block; font-size: 25rpx; font-weight: 650; }
.break-sharing__description { display: block; margin-top: 4rpx; color: #4b6455; font-size: 21rpx; }
.break-sharing__button { flex: none; margin: 0; background: #f8faf5; color: #244a3c; font-size: 23rpx; }
.break-partner-details {
  display: grid;
  margin-top: 17rpx;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12rpx;
}
.break-partner-detail {
  display: flex;
  min-width: 0;
  min-height: 72rpx;
  padding: 7rpx 12rpx;
  align-items: center;
  gap: 8rpx;
  border: 1rpx solid #dce5d9;
  border-radius: 17rpx;
  background: #fcfdfb;
}
.break-partner-detail image { width: 43rpx; height: 43rpx; flex: none; }
.break-partner-detail__title { min-width: 0; flex: 1; font-size: 22rpx; font-weight: 600; }
.break-partner-detail__count { color: #416050; font-size: 22rpx; font-weight: 650; white-space: nowrap; }
.break-summary__stage {
  position: relative;
  display: flex;
  min-width: 0;
  width: 100%;
  max-width: 242rpx;
  height: 224rpx;
  align-items: center;
  justify-content: center;
  justify-self: center;
}
.break-summary__pool::before {
  position: absolute;
  inset: 38% 8% 15%;
  border: 1rpx solid #8faa9252;
  border-radius: 50%;
  background: #c4dac468;
  box-shadow: 0 0 0 13rpx #b9d1b63b, 0 0 0 26rpx #b9d1b620;
  transform: rotate(-8deg);
  content: '';
}
.break-summary__fish { position: relative; display: block; width: 100%; max-width: 240rpx; height: 190rpx; }
.break-summary__tray::before,
.break-summary__tray::after {
  position: absolute;
  box-sizing: border-box;
  border-radius: 50%;
  content: '';
}
.break-summary__tray::before {
  inset: 4rpx 8rpx 7rpx;
  border: 7rpx solid #516a5a;
  background: radial-gradient(ellipse at 37% 28%, #a4b99d 0%, #8da88f 62%, #789681 100%);
  box-shadow: inset 0 4rpx 13rpx #334e415c, 0 5rpx 0 #3d564a, 0 10rpx 15rpx #3e574438;
}
.break-summary__tray::after {
  inset: 6rpx 10rpx 9rpx;
  z-index: 1;
  border: 1rpx solid #c5d9bd96;
  box-shadow: inset 0 0 0 3rpx #d3e0cb28;
  pointer-events: none;
}
.break-summary__sticker {
  position: absolute;
  display: block;
  filter: drop-shadow(1rpx 4rpx 3rpx #293c35a6);
  transform: translate(-50%, -50%) rotate(var(--sticker-angle));
}
.break-summary__sticker--in-flight { visibility: hidden; }
.break-summary__sticker--bump { animation: break-sticker-bump 340ms ease-out both; }
@keyframes break-sticker-bump {
  0%, 100% { transform: translate(-50%, -50%) rotate(var(--sticker-angle)); }
  25% {
    transform: translate(-50%, -50%) translate(var(--impact-x), var(--impact-y))
      rotate(calc(var(--sticker-angle) + var(--impact-angle)));
  }
  55% {
    transform: translate(-50%, -50%) translate(calc(var(--impact-x) * -.28), calc(var(--impact-y) * -.28))
      rotate(calc(var(--sticker-angle) - var(--impact-angle) * .5));
  }
  78% {
    transform: translate(-50%, -50%) translate(calc(var(--impact-x) * .16), calc(var(--impact-y) * .16))
      rotate(calc(var(--sticker-angle) + var(--impact-angle) * .2));
  }
}
.break-heading {
  display: grid;
  min-height: 88rpx;
  margin: 16rpx 2rpx 0;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  font-size: 32rpx;
  font-weight: 700;
}
.break-date { color: #4e635c; font-size: 24rpx; font-weight: 400; white-space: nowrap; }
.break-undo { display: flex; min-height: 88rpx; padding: 0 10rpx; align-items: center; justify-self: end; color: #255b4b; font-size: 25rpx; font-weight: 550; white-space: nowrap; }
.break-pressed { opacity: .6; }
.break-undo-overlay {
  position: fixed;
  z-index: 40;
  display: flex;
  box-sizing: border-box;
  inset: 0;
  padding: 32rpx;
  align-items: center;
  justify-content: center;
  background: #1c362c73;
}
.break-undo-dialog {
  position: relative;
  box-sizing: border-box;
  width: 100%;
  max-width: 560rpx;
  padding: 34rpx 32rpx 30rpx;
  border: 1rpx solid #e5e5d4;
  border-radius: 36rpx;
  background: radial-gradient(ellipse at 50% 0%, #edf2df 0%, #faf5e8 61%);
  color: #244a3c;
  box-shadow: 0 22rpx 54rpx #142d2570;
  text-align: center;
  animation: break-undo-dialog-in 180ms ease-out both;
}
.break-undo-dialog__close {
  position: absolute;
  z-index: 1;
  top: 14rpx;
  right: 14rpx;
  display: flex;
  width: 68rpx;
  height: 68rpx;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: #4b6455;
  font-size: 43rpx;
  line-height: 1;
}
.break-undo-dialog__pool {
  position: relative;
  display: flex;
  height: 150rpx;
  align-items: center;
  justify-content: center;
}
.break-undo-dialog__pool::before {
  position: absolute;
  bottom: 17rpx;
  left: 50%;
  width: 148rpx;
  height: 63rpx;
  transform: translateX(-50%);
  border: 1rpx solid #a7c3a8;
  border-radius: 50%;
  background: #bdd7bb70;
  box-shadow: 0 0 0 12rpx #cae0c94a;
  content: '';
}
.break-undo-dialog__pool image { position: relative; width: 162rpx; height: 142rpx; }
.break-undo-dialog__title { display: block; margin-top: 15rpx; font-size: 34rpx; font-weight: 750; line-height: 1.4; }
.break-undo-dialog__message { margin-top: 12rpx; color: #50675a; font-size: 26rpx; line-height: 1.55; }
.break-undo-dialog__message text { display: block; }
.break-undo-dialog__confirm {
  display: flex;
  min-height: 78rpx;
  margin-top: 25rpx;
  align-items: center;
  justify-content: center;
  border-radius: 21rpx;
  background: #285c48;
  color: #fffefa;
  font-size: 27rpx;
  font-weight: 700;
}
@keyframes break-undo-dialog-in {
  from { opacity: 0; transform: translateY(12rpx) scale(.96); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
.break-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18rpx; }
.break-action { display: grid; min-width: 0; padding: 20rpx 20rpx 17rpx; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 0 6rpx; border: 1rpx solid #d9e4de; border-radius: 26rpx; background: #fcfdfb; }
.break-action--pressed { border-color: #255b4b; background: #dfefe6; }
.break-action__icon {
  position: relative;
  display: flex;
  width: 76rpx;
  height: 76rpx;
  margin-bottom: 12rpx;
  align-items: center;
  justify-content: center;
  border-radius: 20rpx;
  background: var(--icon-background);
}
.break-action--drink { --icon-background: #faeadd; }
.break-action--eyes { --icon-background: #e6f1fa; }
.break-action--walk { --icon-background: #fff0dc; }
.break-action--toilet { --icon-background: #e3f0e9; }
.break-action--stretch { --icon-background: #f1eaf8; }
.break-action--mood { --icon-background: #fbf2d7; }
.break-action--boss_noise { --icon-background: #f8e9ef; }
.break-action--study { --icon-background: #e2efe1; }
.break-action__art { display: block; width: 70rpx; height: 70rpx; }
.break-sticker-flight {
  position: fixed;
  z-index: 5;
  display: block;
  pointer-events: none;
  filter: drop-shadow(1rpx 4rpx 3rpx #293c35a6);
  animation: break-sticker-throw 460ms both;
}
@keyframes break-sticker-throw {
  0% {
    transform: rotate(-8deg) scale(.81);
    animation-timing-function: cubic-bezier(.2, .62, .4, 1);
  }
  70% {
    transform: translate(var(--flight-crest-x), var(--flight-crest-y)) rotate(24deg) scale(1.1);
    animation-timing-function: cubic-bezier(.55, 0, .9, .45);
  }
  100% { transform: translate(var(--flight-x), var(--flight-y)) rotate(var(--flight-angle)); }
}
@media (prefers-reduced-motion: reduce) {
  .break-undo-dialog { animation: none; }
  .break-sticker-flight { display: none; animation: none; }
  .break-summary__sticker--in-flight { visibility: visible; }
  .break-summary__sticker--bump { animation: none; }
}
.break-count { align-self: start; justify-self: end; margin-top: 8rpx; color: #4e635c; font-size: 23rpx; white-space: nowrap; }
.break-count__number { color: #172c28; font-size: 30rpx; font-weight: 700; font-variant-numeric: tabular-nums; }
.break-action__title { font-size: 30rpx; font-weight: 700; line-height: 1.4; }
.break-action__plus { justify-self: end; color: #255b4b; font-size: 42rpx; line-height: 1; }
.break-action__examples { grid-column: 1 / -1; margin-top: 7rpx; color: #4e635c; font-size: 23rpx; line-height: 1.4; }
</style>
