<script setup lang="ts">
import AppIcon from '@/components/AppIcon.vue'
import { updateAcknowledgements, updateRecords } from '@/data/update-records'
import { useAppShare } from '@/utils/share'

useAppShare()

// 更新内容来自前端静态记录，不依赖登录状态或后端接口。
const latestRecord = updateRecords[0]
const previousRecords = updateRecords.slice(1)
</script>

<template>
  <view class="page-shell updates-page">
    <view class="updates-head">
      <text class="eyebrow">UPDATES & COMMUNITY</text>
      <text class="updates-head__title">一起，让爱恋存档变得更好</text>
      <text class="updates-head__desc">每一次认真使用、每一条温柔建议，都在帮助这里慢慢成长。</text>
    </view>

    <view class="thanks-card card">
      <view class="thanks-card__top">
        <view class="thanks-card__icon"><AppIcon name="heart" :size="24" filled /></view>
        <view class="thanks-card__copy">
          <text class="thanks-card__eyebrow">共同创造</text>
          <text class="thanks-card__title">感谢每一位共建者</text>
        </view>
      </view>
      <text class="thanks-card__desc">谢谢你们愿意留下声音，让一些小小的想法真正发生。</text>
      <view class="thanks-names">
        <view v-for="nickname in updateAcknowledgements" :key="nickname" class="thanks-name">
          <text>@{{ nickname }}</text>
        </view>
      </view>
    </view>

    <view class="updates-section-head">
      <text class="updates-section-head__title">更新记录</text>
      <text class="updates-section-head__desc">最近的变化都在这里</text>
    </view>

    <view v-if="latestRecord" class="latest-card card">
      <view class="latest-card__top">
        <view class="latest-card__icon"><AppIcon name="heart" :size="25" filled /></view>
        <view class="latest-card__meta">
          <text class="latest-card__badge">最新更新</text>
          <text class="record-date">{{ latestRecord.date }}</text>
        </view>
      </view>
      <text class="record-title">{{ latestRecord.title }}</text>
      <text class="record-summary">{{ latestRecord.summary }}</text>
      <view class="record-items">
        <view v-for="item in latestRecord.items" :key="item" class="record-item">
          <view class="record-item__mark"><AppIcon name="check" :size="12" color="#ffffff" /></view>
          <text>{{ item }}</text>
        </view>
      </view>
    </view>

    <view v-if="previousRecords.length" class="previous-section">
      <view class="section-head">
        <text class="section-head__title">往期更新</text>
        <text class="section-head__count">{{ previousRecords.length }} 次变化</text>
      </view>

      <view class="timeline">
        <view v-for="record in previousRecords" :key="record.date" class="timeline-row">
          <view class="timeline-axis">
            <view class="timeline-dot" />
            <view class="timeline-line" />
          </view>
          <view class="record-card card">
            <text class="record-date">{{ record.date }}</text>
            <text class="record-title">{{ record.title }}</text>
            <text class="record-summary">{{ record.summary }}</text>
            <view class="record-items">
              <view v-for="item in record.items" :key="item" class="record-item">
                <view class="record-item__bullet" />
                <text>{{ item }}</text>
              </view>
            </view>
          </view>
        </view>
      </view>
    </view>

    <text class="updates-footer">谢谢你，陪爱恋存档一起慢慢变好。</text>
  </view>
</template>

<style scoped lang="scss">
.updates-page { min-height: 100vh; padding-bottom: calc(58rpx + env(safe-area-inset-bottom)); }
.updates-head { padding: 12rpx 2rpx 36rpx; }
.updates-head__title,
.updates-head__desc { display: block; }
.updates-head__title { margin-top: 18rpx; color: #3f3533; font-size: 44rpx; font-weight: 750; line-height: 1.3; }
.updates-head__desc { margin-top: 14rpx; color: #817471; font-size: 23rpx; line-height: 1.7; }
.thanks-card { position: relative; overflow: hidden; padding: 30rpx 28rpx 32rpx; border: 1rpx solid rgba(216, 114, 99, .22); background: linear-gradient(145deg, #fff8f4, #ffede8); }
.thanks-card::after { position: absolute; right: -72rpx; top: -84rpx; width: 230rpx; height: 230rpx; content: ''; border-radius: 50%; background: rgba(255, 255, 255, .45); pointer-events: none; }
.thanks-card__top { position: relative; z-index: 1; display: flex; align-items: center; }
.thanks-card__icon { display: flex; width: 68rpx; height: 68rpx; flex: none; align-items: center; justify-content: center; border-radius: 22rpx; background: #f4c8ba; color: #ad594d; box-shadow: 0 8rpx 20rpx rgba(160, 82, 70, .12); }
.thanks-card__copy { min-width: 0; margin-left: 18rpx; }
.thanks-card__eyebrow,
.thanks-card__title,
.thanks-card__desc { display: block; }
.thanks-card__eyebrow { color: #b86b5e; font-size: 19rpx; font-weight: 700; letter-spacing: 2rpx; }
.thanks-card__title { margin-top: 5rpx; color: #483936; font-size: 31rpx; font-weight: 750; }
.thanks-card__desc { position: relative; z-index: 1; margin-top: 22rpx; color: #796965; font-size: 22rpx; line-height: 1.65; }
.thanks-names { position: relative; z-index: 1; display: flex; gap: 14rpx; margin-top: 24rpx; flex-wrap: wrap; }
.thanks-name { display: flex; min-height: 56rpx; padding: 0 22rpx; align-items: center; justify-content: center; border: 1rpx solid rgba(194, 105, 91, .22); border-radius: 999rpx; background: rgba(255, 255, 255, .78); color: #a85449; font-size: 23rpx; font-weight: 750; box-shadow: 0 7rpx 18rpx rgba(129, 75, 66, .06); }
.updates-section-head { display: flex; margin-top: 42rpx; padding: 0 2rpx 18rpx; align-items: flex-end; justify-content: space-between; }
.updates-section-head__title { color: #403633; font-size: 32rpx; font-weight: 750; }
.updates-section-head__desc { color: #9a8984; font-size: 20rpx; }
.latest-card { position: relative; overflow: hidden; padding: 30rpx 28rpx 32rpx; border: 1rpx solid rgba(216, 114, 99, .2); background: linear-gradient(145deg, #fffdfa, #fff1eb); }
.latest-card::after { position: absolute; right: -58rpx; bottom: -86rpx; width: 220rpx; height: 220rpx; content: ''; border-radius: 50%; background: rgba(247, 195, 175, .16); pointer-events: none; }
.latest-card__top { position: relative; z-index: 1; display: flex; align-items: center; }
.latest-card__icon { display: flex; width: 70rpx; height: 70rpx; flex: none; align-items: center; justify-content: center; border-radius: 22rpx; background: #f8d4c7; color: #b75f53; }
.latest-card__meta { min-width: 0; margin-left: 18rpx; }
.latest-card__badge,
.record-date,
.record-title,
.record-summary { display: block; }
.latest-card__badge { color: #b65f52; font-size: 20rpx; font-weight: 750; }
.record-date { margin-top: 6rpx; color: #9b8a85; font-size: 20rpx; }
.record-title { position: relative; z-index: 1; margin-top: 24rpx; color: #403633; font-size: 31rpx; font-weight: 750; line-height: 1.4; }
.record-summary { position: relative; z-index: 1; margin-top: 9rpx; color: #81736f; font-size: 22rpx; line-height: 1.6; }
.record-items { position: relative; z-index: 1; margin-top: 24rpx; padding-top: 20rpx; border-top: 1rpx solid rgba(226, 203, 193, .72); }
.record-item { display: flex; min-width: 0; align-items: flex-start; color: #625653; font-size: 23rpx; line-height: 1.65; }
.record-item + .record-item { margin-top: 13rpx; }
.record-item text { min-width: 0; flex: 1; }
.record-item__mark { display: flex; width: 29rpx; height: 29rpx; margin: 4rpx 14rpx 0 0; flex: none; align-items: center; justify-content: center; border-radius: 50%; background: #d47b6d; }
.previous-section { margin-top: 42rpx; }
.section-head { display: flex; padding: 0 2rpx 18rpx; align-items: center; justify-content: space-between; }
.section-head__title { color: #403633; font-size: 32rpx; font-weight: 750; }
.section-head__count { color: #9a8984; font-size: 20rpx; }
.timeline-row { display: flex; align-items: stretch; }
.timeline-row + .timeline-row { margin-top: 20rpx; }
.timeline-axis { position: relative; width: 35rpx; flex: none; }
.timeline-dot { position: relative; z-index: 2; width: 16rpx; height: 16rpx; margin: 34rpx auto 0; border: 5rpx solid #f8e2da; border-radius: 50%; background: #cd7768; box-sizing: content-box; }
.timeline-line { position: absolute; top: 56rpx; bottom: -42rpx; left: 50%; width: 2rpx; background: #ecd9d2; transform: translateX(-50%); }
.timeline-row:last-child .timeline-line { display: none; }
.record-card { min-width: 0; flex: 1; padding: 27rpx 26rpx 29rpx; }
.record-card .record-date { margin-top: 0; color: #ac7469; font-weight: 650; }
.record-card .record-title { margin-top: 12rpx; font-size: 28rpx; }
.record-card .record-summary { margin-top: 8rpx; }
.record-card .record-items { margin-top: 20rpx; padding-top: 17rpx; }
.record-item__bullet { width: 9rpx; height: 9rpx; margin: 14rpx 17rpx 0 3rpx; flex: none; border-radius: 50%; background: #d58a7d; }
.updates-footer { display: block; margin-top: 36rpx; color: #9b8b87; font-size: 20rpx; text-align: center; }
</style>
