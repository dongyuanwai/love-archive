<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { onShareAppMessage, onShareTimeline, onShow } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import MoodMark from '@/components/MoodMark.vue'
import SegmentControl from '@/components/SegmentControl.vue'
import { useArchiveStore } from '@/stores/archive'
import { listImportantDays } from '@/api/important-days'
import { getInsightSummary, type InsightPeriod, type InsightSubject, type InsightSummary } from '@/api/insights'
import { getCurrentRelationship } from '@/api/relationships'
import type { MoodKind } from '@/types/domain'
import { todayString } from '@/utils/date'
import { syncTabBarSelection } from '@/utils/tab-bar'

const defaultShareImage = '/static/icons/anniversary-kinds/relationship-active.png'
const shareHomePath = '/pages/index/index'

const store = useArchiveStore()
const owner = ref<InsightSubject>('mine')
const range = ref<InsightPeriod>('week')
const summary = ref<InsightSummary | null>(null)
const calendarSummary = ref<InsightSummary | null>(null)
const reportLoading = ref(store.user.isLoggedIn)
const reportShowLoading = ref(store.user.isLoggedIn)
const reportReady = ref(false)
const reportError = ref('')
const calendarLoading = ref(false)
const calendarError = ref('')
const importantDayCount = ref<number | null>(null)
const importantDayCountUserId = ref('')
const currentMonth = todayString().slice(0, 7)
const calendarMonth = ref(currentMonth)
let calendarRequestId = 0
const ownerOptions = computed(() => [
  { label: '我的情绪', value: 'mine' },
  ...(store.activeRelationship ? [{ label: `${store.activeRelationship.partnerName} 的情绪`, value: 'partner' }] : []),
])
const ranges: Array<{ label: string; value: InsightPeriod }> = [
  { label: '本周', value: 'week' },
  { label: '本月', value: 'month' },
  { label: '三个月', value: 'three_months' },
]
const rangeStart = computed(() => {
  const date = new Date()
  const daysBack = range.value === 'week' ? 6 : range.value === 'month' ? 29 : 89
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() - daysBack)
  return date
})

const report = computed(() => {
  const data = summary.value
  return {
    happy: data?.happyRate || 0,
    sad: data?.sadRate || 0,
    total: data?.total || 0,
    common: data?.emotions[0]?.emotion || '暂无',
    response: data?.responseCount || 0,
  }
})

const periodLabel = computed(() => {
  const start = rangeStart.value
  const end = new Date()
  return `${start.getMonth() + 1}月${start.getDate()}日—${end.getMonth() + 1}月${end.getDate()}日`
})

const calendarMonthLabel = computed(() => {
  const [year, month] = calendarMonth.value.split('-')
  return `${year}年${Number(month)}月`
})
const canGoToNextMonth = computed(() => calendarMonth.value < currentMonth)

interface CalendarDay {
  day: string
  mood: MoodKind | ''
}

const days = computed(() => {
  const [selectedYear, selectedMonth] = calendarMonth.value.split('-').map(Number)
  const year = selectedYear || new Date().getFullYear()
  const month = (selectedMonth || 1) - 1
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const mondayOffset = (new Date(year, month, 1).getDay() + 6) % 7
  const cells: CalendarDay[] = Array.from({ length: mondayOffset }, () => ({ day: '', mood: '' }))
  for (let day = 1; day <= daysInMonth; day++) {
    const dateString = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    const item = calendarSummary.value?.calendar.find((entry) => entry.date === dateString)
    cells.push({ day: String(day), mood: item && item.happy + item.sad ? (item.happy >= item.sad ? 'happy' : 'sad') : '' })
  }
  return cells
})

type ShareImageShape = 'friend' | 'timeline'

const drawRoundedRect = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) => {
  const safeRadius = Math.min(radius, width / 2, height / 2)
  context.beginPath()
  context.moveTo(x + safeRadius, y)
  context.lineTo(x + width - safeRadius, y)
  context.quadraticCurveTo(x + width, y, x + width, y + safeRadius)
  context.lineTo(x + width, y + height - safeRadius)
  context.quadraticCurveTo(x + width, y + height, x + width - safeRadius, y + height)
  context.lineTo(x + safeRadius, y + height)
  context.quadraticCurveTo(x, y + height, x, y + height - safeRadius)
  context.lineTo(x, y + safeRadius)
  context.quadraticCurveTo(x, y, x + safeRadius, y)
  context.closePath()
}

const drawMoodFace = (
  context: CanvasRenderingContext2D,
  mood: MoodKind,
  centerX: number,
  centerY: number,
) => {
  context.save()
  context.strokeStyle = mood === 'happy' ? '#a76848' : '#5e7890'
  context.lineWidth = 1.8
  context.lineCap = 'round'
  context.beginPath()
  if (mood === 'happy') context.arc(centerX, centerY - 1, 5, 0.18 * Math.PI, 0.82 * Math.PI)
  else context.arc(centerX, centerY + 4, 5, 1.18 * Math.PI, 1.82 * Math.PI)
  context.stroke()
  context.restore()
}

const calendarShareKey = (shape: ShareImageShape) => [
  shape,
  calendarMonth.value,
  ...days.value.map((item) => `${item.day}:${item.mood}`),
].join('|')
const calendarShareCache = new Map<string, string>()

const renderCalendarShareImage = (shape: ShareImageShape) => new Promise<string>((resolve, reject) => {
  const cacheKey = calendarShareKey(shape)
  const cachedPath = calendarShareCache.get(cacheKey)
  if (cachedPath) {
    resolve(cachedPath)
    return
  }

  // #ifdef MP-WEIXIN
  const canvasWidth = 500
  const canvasHeight = shape === 'friend' ? 400 : 500
  const query = uni.createSelectorQuery()
  query.select('#calendarShareCanvas').fields({ node: true, size: true }, (result) => {
    const info = (Array.isArray(result) ? result[0] : result) as unknown as {
      node?: {
        width: number
        height: number
        getContext: (type: '2d') => CanvasRenderingContext2D
        requestAnimationFrame?: (callback: () => void) => number
      }
    }
    const canvas = info?.node
    if (!canvas) {
      reject(new Error('\u60c5\u7eea\u65e5\u5386\u5206\u4eab\u56fe\u751f\u6210\u5931\u8d25'))
      return
    }

    const pixelRatio = Math.min(uni.getWindowInfo().pixelRatio || 1, 3)
    canvas.width = canvasWidth * pixelRatio
    canvas.height = canvasHeight * pixelRatio
    const context = canvas.getContext('2d')
    context.scale(pixelRatio, pixelRatio)

    context.fillStyle = '#fff8f5'
    context.fillRect(0, 0, canvasWidth, canvasHeight)

    const gradient = context.createLinearGradient(0, 0, canvasWidth, canvasHeight)
    gradient.addColorStop(0, '#fce9ee')
    gradient.addColorStop(1, '#fff7ef')
    context.fillStyle = gradient
    context.fillRect(0, 0, canvasWidth, 94)

    context.fillStyle = '#a8645a'
    context.font = '600 12px sans-serif'
    context.fillText('LOVE ARCHIVE', 30, 28)
    context.fillStyle = '#4d403e'
    context.font = '700 27px sans-serif'
    context.fillText('\u8fd9\u4e2a\u6708\u7684\u5fc3\u60c5\u5929\u6c14', 30, 62)
    context.fillStyle = '#8d7772'
    context.font = '500 15px sans-serif'
    context.textAlign = 'right'
    context.fillText(calendarMonthLabel.value, canvasWidth - 30, 59)
    context.textAlign = 'left'

    const weekdays = ['\u4e00', '\u4e8c', '\u4e09', '\u56db', '\u4e94', '\u516d', '\u65e5']
    const gridLeft = 29
    const gridTop = 125
    const columnWidth = 63
    const rowHeight = 38
    context.fillStyle = '#9a8782'
    context.font = '500 12px sans-serif'
    context.textAlign = 'center'
    weekdays.forEach((weekday, index) => {
      context.fillText(weekday, gridLeft + index * columnWidth + 28, 113)
    })

    Array.from({ length: 42 }).forEach((_, index) => {
      const item = days.value[index]
      if (!item?.day) return
      const column = index % 7
      const row = Math.floor(index / 7)
      const x = gridLeft + column * columnWidth
      const y = gridTop + row * rowHeight

      if (item.mood) {
        drawRoundedRect(context, x, y, 56, 32, 10)
        context.fillStyle = item.mood === 'happy' ? '#fff0e3' : '#e9f0f6'
        context.fill()
      }

      context.fillStyle = item.mood === 'happy' ? '#9d6246' : item.mood === 'sad' ? '#587188' : '#746460'
      context.font = '600 13px sans-serif'
      context.textAlign = 'left'
      context.fillText(item.day, x + 9, y + 21)
      if (item.mood) drawMoodFace(context, item.mood, x + 42, y + 15)
    })

    const happyDays = days.value.filter((item) => item.mood === 'happy').length
    const sadDays = days.value.filter((item) => item.mood === 'sad').length
    const footerY = shape === 'friend' ? 382 : 456
    if (shape === 'timeline') {
      drawRoundedRect(context, 30, 375, 440, 50, 16)
      context.fillStyle = '#ffffff'
      context.fill()
      context.fillStyle = '#a76848'
      context.font = '600 14px sans-serif'
      context.textAlign = 'left'
      context.fillText(`\u5f00\u5fc3 ${happyDays} \u5929`, 54, 406)
      context.fillStyle = '#5e7890'
      context.fillText(`\u96be\u8fc7 ${sadDays} \u5929`, 156, 406)
      context.fillStyle = '#8d7a76'
      context.font = '400 13px sans-serif'
      context.textAlign = 'right'
      context.fillText('\u5f00\u5fc3\u548c\u96be\u8fc7\uff0c\u90fd\u503c\u5f97\u88ab\u6e29\u67d4\u63a5\u4f4f', 446, 406)
    }
    context.fillStyle = '#a58f8a'
    context.font = '400 12px sans-serif'
    context.textAlign = 'center'
    context.fillText('\u6765\u81ea\u300c\u7231\u604b\u5b58\u6863\u300d \u00b7 \u613f\u6bcf\u4e00\u79cd\u5fc3\u60c5\uff0c\u90fd\u88ab\u6e29\u67d4\u770b\u89c1', canvasWidth / 2, footerY)

    const exportImage = () => {
      uni.canvasToTempFilePath({
        canvasId: 'calendarShareCanvas',
        canvas,
        x: 0,
        y: 0,
        width: canvasWidth,
        height: canvasHeight,
        destWidth: canvasWidth * 2,
        destHeight: canvasHeight * 2,
        fileType: 'png',
        success: ({ tempFilePath }) => {
          calendarShareCache.set(cacheKey, tempFilePath)
          resolve(tempFilePath)
        },
        fail: reject,
      })
    }
    if (canvas.requestAnimationFrame) canvas.requestAnimationFrame(exportImage)
    else setTimeout(exportImage, 16)
  })
  query.exec()
  // #endif

  // #ifndef MP-WEIXIN
  reject(new Error('\u5f53\u524d\u5e73\u53f0\u4e0d\u652f\u6301\u751f\u6210\u5fae\u4fe1\u5206\u4eab\u56fe'))
  // #endif
})

const calendarShareTitle = computed(() => `\u8fd9\u662f\u6211 ${calendarMonthLabel.value}\u7684\u5fc3\u60c5\u5929\u6c14`)
const canShareCalendar = computed(() => store.user.isLoggedIn && owner.value === 'mine' && !!calendarSummary.value && !calendarError.value)
const officialAccountShareLoading = ref(false)

interface OfficialAccountShareResult {
  status?: string
  postUrl?: string
}

interface OfficialAccountShareOptions {
  title: string
  content?: string
  tags?: string[]
  images?: string[]
  recommendPath?: string
  recommendTitle?: string
  success?: (result: OfficialAccountShareResult) => void
  fail?: (error: { errMsg?: string }) => void
}

interface WechatOfficialAccountShareApi {
  canIUse?: (schema: string) => boolean
  shareToOfficialAccount?: (options: OfficialAccountShareOptions) => void
}

declare const wx: WechatOfficialAccountShareApi

const publishCalendarToOfficialAccount = () => {
  if (!canShareCalendar.value || officialAccountShareLoading.value) return

  // #ifdef MP-WEIXIN
  const wechatApi = wx
  if (!wechatApi.shareToOfficialAccount || wechatApi.canIUse?.('shareToOfficialAccount') === false) {
    uni.showModal({
      title: '\u5f53\u524d\u5fae\u4fe1\u7248\u672c\u6682\u4e0d\u652f\u6301',
      content: '\u8bf7\u5347\u7ea7\u5fae\u4fe1\u540e\uff0c\u518d\u5c1d\u8bd5\u53d1\u5e03\u8d34\u56fe\u3002',
      showCancel: false,
    })
    return
  }

  uni.showModal({
    title: '\u53d1\u5e03\u4e3a\u5fae\u4fe1\u8d34\u56fe\uff1f',
    content: '\u8d34\u56fe\u53d1\u8868\u540e\u53ef\u80fd\u88ab\u516c\u5f00\u770b\u5230\uff0c\u672c\u6b21\u53ea\u4f1a\u5e26\u5165\u4f60\u7684\u60c5\u7eea\u65e5\u5386\uff0c\u4e0d\u5305\u542b\u5177\u4f53\u5fc3\u60c5\u5185\u5bb9\u3002',
    confirmText: '\u7ee7\u7eed\u53d1\u8868',
    confirmColor: '#d27466',
    success: (result) => {
      if (!result.confirm) return
      officialAccountShareLoading.value = true
      uni.showLoading({ title: '\u6b63\u5728\u751f\u6210\u8d34\u56fe\u2026', mask: true })
      void renderCalendarShareImage('timeline')
        .then((imagePath) => {
          uni.hideLoading()
          const happyDays = days.value.filter((item) => item.mood === 'happy').length
          const sadDays = days.value.filter((item) => item.mood === 'sad').length
          wechatApi.shareToOfficialAccount?.({
            title: `${calendarMonthLabel.value}\u7684\u5fc3\u60c5\u5929\u6c14`,
            content: `\u8fd9\u4e2a\u6708\uff0c\u6211\u8bb0\u5f55\u4e86\u5f00\u5fc3 ${happyDays} \u5929\u3001\u96be\u8fc7 ${sadDays} \u5929\u3002\u6bcf\u4e00\u79cd\u611f\u53d7\uff0c\u90fd\u503c\u5f97\u88ab\u6e29\u67d4\u770b\u89c1\u3002`,
            tags: ['\u7231\u604b\u5b58\u6863', '\u5fc3\u60c5\u8bb0\u5f55', '\u60c5\u7eea\u65e5\u5386'],
            images: [imagePath],
            recommendPath: 'pages/index/index',
            recommendTitle: '\u6253\u5f00\u7231\u604b\u5b58\u6863',
            success: () => {
              uni.showToast({ title: '\u8d34\u56fe\u5df2\u53d1\u8868', icon: 'success' })
            },
            fail: (error) => {
              const message = error.errMsg || ''
              if (/cancel|exit/i.test(message)) return
              uni.showToast({ title: '\u6682\u65f6\u65e0\u6cd5\u53d1\u8868\u8d34\u56fe', icon: 'none' })
            },
          })
        })
        .catch(() => {
          uni.hideLoading()
          uni.showToast({ title: '\u8d34\u56fe\u751f\u6210\u5931\u8d25', icon: 'none' })
        })
        .finally(() => {
          officialAccountShareLoading.value = false
        })
    },
  })
  // #endif

  // #ifndef MP-WEIXIN
  uni.showToast({ title: '\u8bf7\u5728\u5fae\u4fe1\u5c0f\u7a0b\u5e8f\u4e2d\u4f53\u9a8c', icon: 'none' })
  // #endif
}

onShareAppMessage(() => {
  const fallback = {
    title: canShareCalendar.value ? calendarShareTitle.value : '\u7231\u604b\u5b58\u6863\uff5c\u613f\u6bcf\u4e00\u79cd\u5fc3\u60c5\uff0c\u90fd\u88ab\u6e29\u67d4\u770b\u89c1',
    path: shareHomePath,
    imageUrl: defaultShareImage,
  }
  if (!canShareCalendar.value) return fallback
  return {
    ...fallback,
    promise: renderCalendarShareImage('friend')
      .then((imageUrl) => ({ ...fallback, imageUrl }))
      .catch(() => fallback),
  }
})

onShareTimeline(() => {
  const fallback = {
    title: canShareCalendar.value ? calendarShareTitle.value : '\u7231\u604b\u5b58\u6863\uff5c\u613f\u6bcf\u4e00\u79cd\u5fc3\u60c5\uff0c\u90fd\u88ab\u6e29\u67d4\u770b\u89c1',
    query: '',
    imageUrl: defaultShareImage,
  }
  if (!canShareCalendar.value) return fallback
  return {
    ...fallback,
    promise: renderCalendarShareImage('timeline')
      .then((imageUrl) => ({ ...fallback, imageUrl }))
      .catch(() => fallback),
  }
})

const loadCalendar = async () => {
  if (!store.user.isLoggedIn) {
    calendarSummary.value = null
    return
  }
  const requestId = ++calendarRequestId
  const requestedMonth = calendarMonth.value
  calendarLoading.value = true
  calendarError.value = ''
  calendarSummary.value = null
  try {
    const result = await getInsightSummary('month', owner.value, requestedMonth)
    if (requestId === calendarRequestId) calendarSummary.value = result
  } catch (error) {
    if (requestId === calendarRequestId) {
      calendarError.value = error instanceof Error ? error.message : '月份加载失败'
    }
  } finally {
    if (requestId === calendarRequestId) calendarLoading.value = false
  }
}

const changeCalendarMonth = (offset: number) => {
  if (offset > 0 && !canGoToNextMonth.value) return
  const [year, month] = calendarMonth.value.split('-').map(Number)
  const next = new Date(year || new Date().getFullYear(), (month || 1) - 1 + offset, 1)
  calendarMonth.value = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`
  void loadCalendar()
}

const onCalendarMonthChange = (event: { detail: { value: string } }) => {
  const nextMonth = event.detail.value.slice(0, 7)
  if (!nextMonth || nextMonth === calendarMonth.value || nextMonth > currentMonth) return
  calendarMonth.value = nextMonth
  void loadCalendar()
}

const loadReport = async (showLoading = true, refreshImportantDays = false) => {
  if (!store.user.isLoggedIn) {
    summary.value = null
    importantDayCount.value = null
    importantDayCountUserId.value = ''
    return
  }
  const currentUserId = store.user.id || ''
  if (importantDayCountUserId.value !== currentUserId) {
    importantDayCount.value = null
    importantDayCountUserId.value = currentUserId
  }
  reportLoading.value = true
  reportShowLoading.value = showLoading
  reportError.value = ''
  try {
    const current = await getCurrentRelationship()
    store.setCurrentRelationship(current)
    if (owner.value === 'partner' && !current.active) owner.value = 'mine'
    const importantDaysRequest = refreshImportantDays || importantDayCount.value === null
      ? listImportantDays({ page: 1, pageSize: 1 })
      : Promise.resolve(null)
    const [reportResult, calendarResult, importantDaysResult] = await Promise.allSettled([
      getInsightSummary(range.value, owner.value),
      getInsightSummary('month', owner.value, calendarMonth.value),
      importantDaysRequest,
    ])
    if (reportResult.status === 'rejected') throw reportResult.reason
    summary.value = reportResult.value
    if (calendarResult.status === 'fulfilled') {
      calendarSummary.value = calendarResult.value
      calendarError.value = ''
    } else {
      calendarSummary.value = null
      calendarError.value = calendarResult.reason instanceof Error ? calendarResult.reason.message : '月份加载失败'
    }
    if (importantDaysResult.status === 'fulfilled' && importantDaysResult.value) {
      importantDayCount.value = importantDaysResult.value.pagination.total
    }
  } catch (error) {
    reportError.value = error instanceof Error ? error.message : '情绪报告加载失败'
  } finally {
    reportLoading.value = false
    reportShowLoading.value = false
    reportReady.value = true
  }
}

onShow(() => {
  // #ifdef MP-WEIXIN
  uni.showShareMenu({ menus: ['shareAppMessage', 'shareTimeline'] })
  // #endif
  syncTabBarSelection()
  void loadReport(!reportReady.value, true)
})
watch([owner, range], () => { void loadReport(true) })
</script>

<template>
  <view class="page-shell insights-page">
    <view class="insights-head">
      <view class="insights-head__top">
        <text class="eyebrow">LOOKING BACK</text>
        <view v-if="canShareCalendar" class="calendar-share-actions">
          <view
            class="calendar-share-button calendar-share-button--official"
            :class="{ 'calendar-share-button--loading': officialAccountShareLoading }"
            hover-class="calendar-share-button--pressed"
            role="button"
            aria-label="将当前月份的情绪日历发布为微信贴图"
            @tap="publishCalendarToOfficialAccount"
          >
            <view class="calendar-share-button__icon">
              <AppIcon name="document" :size="15" color="#ffffff" />
            </view>
            <text class="calendar-share-button__label">发布贴图</text>
          </view>
          <button
            class="calendar-share-button calendar-share-button--friend"
            open-type="share"
            hover-class="calendar-share-button--pressed"
            aria-label="分享当前月份的情绪日历"
          >
            <view class="calendar-share-button__icon">
              <AppIcon name="share" :size="15" color="#ffffff" />
            </view>
            <text class="calendar-share-button__label">分享</text>
          </button>
        </view>
      </view>
      <text class="insights-head__title">看见情绪，也看见自己</text>
      <text class="insights-head__desc">统计只是一面小镜子，不为情绪打分。</text>
    </view>

    <view v-if="reportLoading && !reportReady" class="insights-skeleton" aria-label="正在整理情绪报告">
      <view class="skeleton-block skeleton-owner" />

      <view class="section-heading calendar-heading">
        <view><view class="skeleton-block skeleton-line skeleton-heading-title" /><view class="skeleton-block skeleton-line skeleton-heading-desc" /></view>
        <view class="skeleton-block skeleton-line skeleton-legend" />
      </view>
      <view class="calendar-card card skeleton-card">
        <view class="week-row"><text v-for="item in ['一','二','三','四','五','六','日']" :key="item">{{ item }}</text></view>
        <view class="days-grid"><view v-for="item in 42" :key="item" class="day skeleton-block skeleton-day" /></view>
      </view>

      <view class="range-tabs skeleton-tabs">
        <view v-for="item in 3" :key="item" class="skeleton-block skeleton-pill" />
      </view>

      <view class="overview card skeleton-card skeleton-overview">
        <view class="overview__head"><view><view class="skeleton-block skeleton-line skeleton-kicker" /><view class="skeleton-block skeleton-line skeleton-overview-title" /></view><view class="skeleton-block skeleton-line skeleton-period" /></view>
        <view class="skeleton-balance"><view class="skeleton-block skeleton-mood" /><view class="skeleton-block skeleton-mood" /></view>
        <view class="skeleton-block skeleton-bar" />
        <view class="skeleton-block skeleton-line skeleton-note" />
      </view>

      <view class="stats-grid">
        <view v-for="item in 4" :key="item" class="stat-card card skeleton-card skeleton-stat"><view class="skeleton-block skeleton-stat-icon" /><view class="skeleton-block skeleton-line skeleton-stat-value" /><view class="skeleton-block skeleton-line skeleton-stat-label" /></view>
      </view>
    </view>
    <view v-else-if="reportError && !summary" class="empty-state card insights-empty">
      <text class="empty-state__title">情绪报告暂时无法打开</text>
      <text class="empty-state__desc">{{ reportError }}</text>
      <button class="report-retry" @tap="loadReport">重新加载</button>
    </view>
    <template v-else-if="store.user.isLoggedIn">
    <view class="report-content" :class="{ 'report-content--refreshing': reportShowLoading }">
    <SegmentControl v-model="owner" :options="ownerOptions" class="owner-switch" />

    <view class="section-heading calendar-heading">
      <view><text class="section-title">情绪日历</text><text class="section-desc">按月回看每一种心情</text></view>
      <view class="calendar-legend">
        <view class="calendar-legend__item calendar-legend__item--happy"><MoodMark mood="happy" size="tiny" /><text>开心</text></view>
        <view class="calendar-legend__item calendar-legend__item--sad"><MoodMark mood="sad" size="tiny" /><text>难过</text></view>
      </view>
    </view>
    <view class="calendar-card card">
      <view class="calendar-toolbar">
        <view class="month-nav" hover-class="month-nav--pressed" role="button" aria-label="查看上个月" @tap="changeCalendarMonth(-1)">
          <view class="month-nav__icon month-nav__icon--previous"><AppIcon name="chevron" :size="17" /></view>
        </view>
        <picker mode="date" fields="month" :value="`${calendarMonth}-01`" :end="todayString()" @change="onCalendarMonthChange">
          <view class="month-picker">
            <AppIcon name="calendar" :size="17" />
            <text>{{ calendarMonthLabel }}</text>
            <view class="month-picker__chevron"><AppIcon name="chevron" :size="13" /></view>
          </view>
        </picker>
        <view
          class="month-nav"
          :class="{ 'month-nav--disabled': !canGoToNextMonth }"
          :hover-class="canGoToNextMonth ? 'month-nav--pressed' : 'none'"
          role="button"
          :aria-disabled="!canGoToNextMonth"
          aria-label="查看下个月"
          @tap="changeCalendarMonth(1)"
        >
          <AppIcon name="chevron" :size="17" />
        </view>
      </view>
      <view v-if="calendarError && !calendarLoading" class="calendar-error">
        <text class="calendar-error__title">这个月暂时无法读取</text>
        <text class="calendar-error__desc">{{ calendarError }}</text>
        <view class="calendar-error__retry" hover-class="calendar-error__retry--pressed" role="button" @tap="loadCalendar">重新加载</view>
      </view>
      <template v-else>
        <view class="week-row"><text v-for="item in ['一','二','三','四','五','六','日']" :key="item">{{ item }}</text></view>
        <view class="days-grid">
          <view
            v-for="(item, index) in days"
            :key="index"
            class="day"
            :class="item.mood ? `day--${item.mood}` : ''"
            :aria-label="item.day && item.mood ? `${item.day}日，${item.mood === 'happy' ? '开心' : '难过'}` : item.day ? `${item.day}日` : undefined"
          >
            <text>{{ item.day }}</text>
            <MoodMark v-if="item.mood" :mood="item.mood" size="tiny" />
          </view>
        </view>
      </template>
      <view v-if="calendarLoading" class="calendar-loading"><LoadingIndicator text="正在翻阅这个月…" compact /></view>
    </view>

    <view class="range-tabs">
      <button v-for="item in ranges" :key="item.value" :class="{ active: range === item.value }" @tap="range = item.value">{{ item.label }}</button>
    </view>

    <view class="overview card">
      <view class="overview__head">
        <view><text class="card-kicker">情绪天气</text><text class="overview__title">{{ report.total ? '这一段心情的样子' : '还没有记录' }}</text></view>
        <text class="overview__period">{{ periodLabel }}</text>
      </view>
      <view class="mood-balance">
        <view class="mood-stat"><MoodMark mood="happy" size="medium" /><view><text class="mood-stat__value">{{ report.happy }}%</text><text class="mood-stat__label">开心时刻</text></view></view>
        <view class="mood-stat"><MoodMark mood="sad" size="medium" /><view><text class="mood-stat__value">{{ report.sad }}%</text><text class="mood-stat__label">难过时刻</text></view></view>
      </view>
      <view class="balance-bar"><view class="balance-bar__happy" :style="{ width: `${report.happy}%` }" /><view class="balance-bar__sad" /></view>
      <text class="gentle-note">{{ report.total ? '每一种感受，都在认真地告诉你什么。' : '写下第一条心情后，这里会慢慢形成属于你的回顾。' }}</text>
    </view>

    <view class="stats-grid">
      <view class="stat-card card"><view class="stat-icon stat-icon--warm"><AppIcon name="calendar" :size="20" /></view><text class="stat-value">{{ report.total }}</text><text class="stat-label">记录次数</text></view>
      <view class="stat-card card"><view class="stat-icon stat-icon--blue"><AppIcon name="calendar" :size="20" /></view><text class="stat-value">{{ importantDayCount ?? '—' }}</text><text class="stat-label">重要日子</text></view>
      <view class="stat-card card"><view class="stat-icon stat-icon--warm"><MoodMark mood="happy" size="small" /></view><text class="stat-value">{{ report.common }}</text><text class="stat-label">常见感受</text></view>
      <view class="stat-card card"><view class="stat-icon stat-icon--blue"><AppIcon name="hug" :size="20" /></view><text class="stat-value">{{ report.response }}</text><text class="stat-label">收到回应</text></view>
    </view>

    <view class="privacy-tip"><AppIcon name="lock" :size="14" /><text>{{ owner === 'mine' ? '这里包含你的全部记录；仅自己可见的内容不会进入 TA 看到的统计。' : '你只能看到 TA 在本段关系中对你公开的记录统计。' }}</text></view>
    </view>
    </template>
    <view v-else class="empty-state card insights-empty">
      <text class="empty-state__title">还没有可回顾的心情</text>
      <text class="empty-state__desc">{{ store.user.isLoggedIn ? '写下第一条记录后，情绪日历会从真实数据中慢慢出现。' : '登录后可以查看你的情绪报告。' }}</text>
    </view>
    <!-- #ifdef MP-WEIXIN -->
    <canvas id="calendarShareCanvas" type="2d" class="share-calendar-canvas" />
    <!-- #endif -->
  </view>
</template>

<style scoped lang="scss">
.insights-page { padding-bottom: calc(184rpx + env(safe-area-inset-bottom)); }
.insights-head { padding: 12rpx 2rpx 34rpx; }
.insights-head__top { display: flex; min-height: 68rpx; align-items: center; justify-content: space-between; }
.calendar-share-actions { display: flex; gap: 10rpx; align-items: center; }
.calendar-share-button { display: flex; box-sizing: border-box; height: 68rpx; margin: 0; padding: 7rpx 18rpx 7rpx 9rpx; gap: 9rpx; align-items: center; justify-content: center; border: 1rpx solid rgba(210, 125, 112, .28); border-radius: 999rpx; background: linear-gradient(135deg, rgba(255, 255, 255, .96), rgba(252, 235, 232, .94)); box-shadow: 0 7rpx 18rpx rgba(165, 91, 79, .10); color: #91554d; font-size: 21rpx; font-weight: 700; line-height: 1; white-space: nowrap; transition: background-color .18s ease, box-shadow .18s ease; }
.calendar-share-button--official { min-width: 148rpx; }
.calendar-share-button--friend { min-width: 116rpx; }
.calendar-share-button::after { border: 0; }
.calendar-share-button__icon { display: flex; width: 48rpx; height: 48rpx; flex: none; align-items: center; justify-content: center; border-radius: 50%; background: linear-gradient(145deg, #dc8071, #c86658); box-shadow: 0 5rpx 11rpx rgba(178, 87, 73, .22); }
.calendar-share-button__label { display: block; line-height: 1; }
.calendar-share-button--pressed { background: #f7dfdb; box-shadow: 0 3rpx 9rpx rgba(165, 91, 79, .10); }
.calendar-share-button--loading { opacity: .58; }
.insights-head__title { display: block; margin-top: 18rpx; font-size: 46rpx; font-weight: 750; }
.insights-head__desc { display: block; margin-top: 14rpx; color: #746663; font-size: 24rpx; }
.report-retry { display:flex;min-height:72rpx;margin:22rpx auto 0;padding:0 28rpx;align-items:center;justify-content:center;border-radius:20rpx;background:#d87263;color:#fff;font-size:23rpx;font-weight:700;line-height:1; }
.range-tabs { display: flex; gap: 14rpx; margin: 28rpx 0; }
.range-tabs button { display: flex; height: 62rpx; padding: 0 28rpx; align-items: center; justify-content: center; border-radius: 999rpx; background: #fff; color: #897a76; font-size: 23rpx; line-height: 1; text-align: center; }
.range-tabs button.active { background: #d87263; color: #fff; font-weight: 700; }
.overview { margin-top: 24rpx; padding: 30rpx; }
.overview__head, .mood-balance, .section-heading, .legend, .calendar-legend, .calendar-legend__item, .privacy-tip { display: flex; align-items: center; }
.overview__head, .section-heading { justify-content: space-between; }
.card-kicker { display: block; color: #a26a60; font-size: 21rpx; font-weight: 700; }
.overview__title { display: block; margin-top: 6rpx; font-size: 31rpx; font-weight: 750; }
.overview__period { color: #817471; font-size: 20rpx; }
.mood-balance { justify-content: space-between; margin-top: 30rpx; }
.mood-stat { display: flex; gap: 13rpx; align-items: center; }
.mood-stat__value, .mood-stat__label { display: block; }
.mood-stat__value { font-size: 32rpx; font-weight: 750; }
.mood-stat__label { margin-top: 3rpx; color: #8f817d; font-size: 20rpx; }
.balance-bar { display: flex; height: 16rpx; margin-top: 24rpx; overflow: hidden; border-radius: 99rpx; background: #d8e4ef; }
.balance-bar__happy { height: 100%; border-radius: 99rpx; background: #f3ae83; transition: width .25s ease; }
.balance-bar__sad { flex: 1; }
.gentle-note { display: block; margin-top: 21rpx; color: #706360; font-size: 22rpx; line-height: 1.7; }
.section-heading { margin-top: 44rpx; }
.section-heading .section-title { display: block; margin: 0; }
.section-desc { display: block; margin-top: 7rpx; color: #9b8c88; font-size: 21rpx; }
.week-row { display: grid; grid-template-columns: repeat(7, 1fr); color: #9e8f8a; font-size: 19rpx; text-align: center; }
.stats-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18rpx; margin-top: 24rpx; }
.stat-card { padding: 24rpx; }.stat-icon { display: flex; width: 57rpx; height: 57rpx; align-items: center; justify-content: center; border-radius: 19rpx; }.stat-icon--warm{background:#fff0e6;color:#a96858}.stat-icon--blue{background:#eaf1f7;color:#67829b}
.stat-value,.stat-label{display:block}.stat-value{margin-top:16rpx;font-size:31rpx;font-weight:750}.stat-label{margin-top:5rpx;color:#938480;font-size:21rpx}
.calendar-heading { margin-top: 28rpx; }
.owner-switch { margin-top: 0; }
.calendar-legend { gap: 10rpx; font-size: 19rpx; }
.calendar-legend__item { gap: 7rpx; padding: 9rpx 13rpx; border: 1rpx solid transparent; border-radius: 999rpx; line-height: 1; }
.calendar-legend__item--happy { border-color: #f3d6c0; background: #fff0e3; color: #a76848; }
.calendar-legend__item--sad { border-color: #d3e0ea; background: #e9f0f6; color: #5e7890; }
.calendar-card { position: relative; margin-top: 18rpx; padding: 22rpx 20rpx 25rpx; overflow: hidden; }
.calendar-toolbar { display: flex; margin-bottom: 24rpx; align-items: center; justify-content: space-between; }
.month-nav { display: flex; width: 62rpx; height: 62rpx; align-items: center; justify-content: center; border: 1rpx solid #ead8d2; border-radius: 19rpx; background: #fff9f6; color: #9b655d; }
.month-nav--pressed { background: #f8e7e1; }
.month-nav--disabled { opacity: .32; }
.month-nav__icon--previous { transform: rotate(180deg); }
.month-picker { display: flex; min-width: 230rpx; height: 62rpx; gap: 10rpx; align-items: center; justify-content: center; border-radius: 20rpx; background: #f8eeeb; color: #765955; font-size: 24rpx; font-weight: 700; line-height: 1; }
.month-picker__chevron { transform: rotate(90deg); color: #a88680; }
.calendar-loading { position: absolute; z-index: 3; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(255, 252, 250, .86); }
.calendar-error { display: flex; min-height: 300rpx; padding: 30rpx; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
.calendar-error__title { color: #675451; font-size: 25rpx; font-weight: 700; }
.calendar-error__desc { max-width: 470rpx; margin-top: 12rpx; color: #9a8985; font-size: 20rpx; line-height: 1.55; }
.calendar-error__retry { display: flex; height: 58rpx; margin-top: 22rpx; padding: 0 24rpx; align-items: center; justify-content: center; border-radius: 18rpx; background: #f7e7e2; color: #a46258; font-size: 21rpx; font-weight: 700; line-height: 1; }
.calendar-error__retry--pressed { background: #efd7d0; }
.week-row{margin-bottom:14rpx}.days-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:8rpx}.day{display:flex;height:68rpx;gap:3rpx;flex-direction:column;align-items:center;justify-content:center;border-radius:18rpx;color:#736461;font-size:22rpx;line-height:1}.day--happy{background:#fff0e3;color:#a76848}.day--sad{background:#e9f0f6;color:#5e7890}
.privacy-tip { gap: 10rpx; margin: 22rpx 8rpx 0; align-items: flex-start; color: #958682; font-size: 20rpx; line-height: 1.6; }
.share-calendar-canvas { position: fixed; z-index: -1; top: -600px; left: -600px; width: 500px; height: 500px; pointer-events: none; opacity: .01; }
.insights-skeleton,.report-content{display:block}.skeleton-block{overflow:hidden;background:linear-gradient(100deg,#f3e6e4 20%,#fbeeed 42%,#f3e6e4 64%);background-size:220% 100%;animation:skeleton-shimmer 1.35s ease-in-out infinite}.skeleton-line{border-radius:999rpx}.skeleton-owner{height:80rpx;border-radius:22rpx}.skeleton-heading-title{width:142rpx;height:36rpx}.skeleton-heading-desc{width:122rpx;height:21rpx;margin-top:7rpx}.skeleton-legend{width:176rpx;height:42rpx;border-radius:999rpx}.skeleton-card{pointer-events:none}.skeleton-day{border-radius:18rpx}.skeleton-tabs{align-items:center}.skeleton-pill{width:112rpx;height:62rpx;border-radius:999rpx}.skeleton-overview{min-height:330rpx}.skeleton-kicker{width:94rpx;height:21rpx}.skeleton-overview-title{width:238rpx;height:31rpx;margin-top:6rpx}.skeleton-period{width:170rpx;height:20rpx}.skeleton-balance{display:flex;margin-top:30rpx;align-items:center;justify-content:space-between}.skeleton-mood{width:205rpx;height:72rpx;border-radius:22rpx}.skeleton-bar{height:16rpx;margin-top:24rpx;border-radius:99rpx}.skeleton-note{width:78%;height:22rpx;margin-top:21rpx}.skeleton-stat{min-height:190rpx}.skeleton-stat-icon{width:57rpx;height:57rpx;border-radius:19rpx}.skeleton-stat-value{width:92rpx;height:31rpx;margin-top:16rpx}.skeleton-stat-label{width:106rpx;height:21rpx;margin-top:5rpx}.report-content--refreshing .calendar-card,.report-content--refreshing .overview,.report-content--refreshing .stat-card{position:relative;overflow:hidden;pointer-events:none}.report-content--refreshing .calendar-card::after,.report-content--refreshing .overview::after,.report-content--refreshing .stat-card::after{position:absolute;z-index:2;inset:0;content:'';background:linear-gradient(100deg,rgba(255,250,248,.34) 20%,rgba(245,226,225,.72) 42%,rgba(255,250,248,.34) 64%);background-size:220% 100%;animation:skeleton-shimmer 1.35s ease-in-out infinite}@keyframes skeleton-shimmer{to{background-position:-220% 0}}
@media (prefers-reduced-motion: reduce) { .balance-bar__happy,.calendar-share-button { transition: none; }.skeleton-block,.report-content--refreshing .calendar-card::after,.report-content--refreshing .overview::after,.report-content--refreshing .stat-card::after{animation:none} }
</style>
