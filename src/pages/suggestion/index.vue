<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { onReachBottom, onShow } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import SegmentControl from '@/components/SegmentControl.vue'
import FeedbackHistory from '@/components/FeedbackHistory.vue'
import { useFeedbackStore } from '@/stores/feedback'
import { submitSuggestion } from '@/api/suggestions'
import { useAppShare } from '@/utils/share'

useAppShare()

const MAX_LENGTH = 1000
const ADMIN_WECHAT_ID = 'dzy0360'
const feedback = useFeedbackStore()
const tab = ref('write')
const tabs = computed(() => [
  { label: '反馈与建议', value: 'write' },
  { label: '我的反馈', value: 'history', unread: feedback.hasUnread },
])
const content = ref('')
const submitting = ref(false)
const trimmedContent = computed(() => content.value.trim())
const canSubmit = computed(() => trimmedContent.value.length > 0 && !submitting.value)

watch(tab, value => {
  if (value === 'history') feedback.load(true)
  uni.pageScrollTo({ scrollTop: 0, duration: 0 })
})
onShow(() => {
  if (tab.value === 'history') feedback.load(true)
})
onReachBottom(() => {
  if (tab.value === 'history') feedback.load()
})

const submit = async () => {
  if (submitting.value) return
  if (!trimmedContent.value) {
    uni.showToast({ title: '请写下反馈或建议内容', icon: 'none' })
    return
  }

  submitting.value = true
  try {
    await submitSuggestion(trimmedContent.value)
    content.value = ''
    if (tab.value === 'history') feedback.load(true)
    else tab.value = 'history'
    uni.showToast({ title: '反馈已送出', icon: 'success' })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '内容提交失败，请稍后再试',
      icon: 'none',
    })
  } finally {
    submitting.value = false
  }
}

const copyAdminWechat = () => {
  uni.setClipboardData({
    data: ADMIN_WECHAT_ID,
    showToast: false,
    success: () => {
      uni.showToast({ title: '微信号已复制', icon: 'success' })
    },
    fail: () => {
      uni.showToast({ title: '复制失败，请手动输入微信号', icon: 'none' })
    },
  })
}
</script>

<template>
  <view class="page-shell suggestion-page">
    <view class="suggestion-head">
      <view class="suggestion-head__icon"><AppIcon name="feedback" :size="27" /></view>
      <text class="eyebrow">A NOTE FOR US</text>
      <text class="suggestion-head__title">{{ tab === 'history' ? '你的留言与回信' : '告诉我们你的想法' }}</text>
      <text class="suggestion-head__desc">{{ tab === 'history' ? '你写下的每一条，我们都会认真读。' : '遇到的问题，期待的改变，都可以写在这里。' }}</text>
    </view>

    <view class="type-section">
      <SegmentControl v-model="tab" :options="tabs" />
    </view>

    <template v-if="tab === 'history'">
      <FeedbackHistory v-if="feedback.notes.length || (!feedback.failed && !feedback.loading)" :notes="feedback.notes" @seen="feedback.seen" />
      <view v-if="feedback.loading" class="history-footer">正在加载…</view>
      <view v-else-if="feedback.failed" class="history-footer" role="button" @tap="feedback.load(!feedback.notes.length)">加载失败，点此重试</view>
    </template>
    <template v-else>
      <view class="suggestion-card card">
        <textarea
          v-model="content"
          class="suggestion-input"
          :maxlength="MAX_LENGTH"
          aria-label="反馈与建议内容"
          placeholder="哪里用着不顺手？有什么希望我们加上的小功能？"
          :disabled="submitting"
          placeholder-class="suggestion-placeholder"
          confirm-type="return"
        />
        <view class="suggestion-meta">
          <text>只需要写下你的真实想法</text>
          <text>{{ content.length }}/{{ MAX_LENGTH }}</text>
        </view>
      </view>

      <view class="privacy-note">
        <AppIcon name="lock" :size="17" />
        <text>提交内容仅用于产品改进，你的对象无法看到</text>
      </view>

      <button
        class="submit-button"
        :class="{ 'submit-button--disabled': !canSubmit }"
        :disabled="!canSubmit"
        :loading="submitting"
        @tap="submit"
      >
        {{ submitting ? '正在送出…' : '提交反馈' }}
      </button>

      <view class="contact-section">
        <text class="contact-section__label">需要进一步沟通？</text>
        <view class="contact-card card" hover-class="contact-card--pressed" @tap="copyAdminWechat">
          <view class="contact-card__icon"><AppIcon name="comment" :size="23" /></view>
          <view class="contact-card__copy">
            <text class="contact-card__title">联系管理员</text>
            <text class="contact-card__desc">点击复制微信号，前往微信搜索添加</text>
          </view>
          <view class="contact-card__action">复制</view>
        </view>
      </view>
    </template>
  </view>
</template>

<style scoped lang="scss">
.suggestion-page {
  padding-top: 28rpx;
}

.suggestion-head {
  display: flex;
  padding: 14rpx 4rpx 40rpx;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.suggestion-head__icon {
  display: flex;
  width: 92rpx;
  height: 92rpx;
  margin-bottom: 22rpx;
  align-items: center;
  justify-content: center;
  border-radius: 30rpx;
  background: linear-gradient(145deg, #ffe5dc, #f9d3c7);
  color: #a65d52;
  box-shadow: 0 12rpx 26rpx rgba(166, 93, 82, 0.1);
}

.suggestion-head__title,
.suggestion-head__desc {
  display: block;
}

.type-section {
  margin-bottom: 22rpx;
}

.history-footer {
  padding: 26rpx 0;
  color: #89726b;
  font-size: 22rpx;
  text-align: center;
}

.suggestion-head__title {
  margin-top: 16rpx;
  font-size: 43rpx;
  font-weight: 750;
  letter-spacing: 1rpx;
}

.suggestion-head__desc {
  max-width: 570rpx;
  margin-top: 14rpx;
  color: #81736f;
  font-size: 24rpx;
  line-height: 1.7;
}

.suggestion-card {
  overflow: hidden;
  padding: 28rpx 28rpx 20rpx;
}

.suggestion-input {
  display: block;
  width: 100%;
  height: 350rpx;
  color: #463a38;
  font-size: 28rpx;
  line-height: 1.75;
}

:deep(.suggestion-placeholder) {
  color: #b2a39f;
}

.suggestion-meta {
  display: flex;
  min-height: 48rpx;
  padding-top: 16rpx;
  align-items: center;
  justify-content: space-between;
  border-top: 1rpx solid #f1e6e0;
  color: #9b8c88;
  font-size: 21rpx;
}

.privacy-note {
  display: flex;
  min-height: 72rpx;
  gap: 10rpx;
  padding: 0 8rpx;
  align-items: center;
  color: #877874;
  font-size: 22rpx;
}

.submit-button {
  display: flex;
  width: 100%;
  min-height: 92rpx;
  margin-top: 14rpx;
  align-items: center;
  justify-content: center;
  border-radius: 28rpx;
  background: linear-gradient(135deg, #d87868, #c9695b);
  color: #fff;
  font-size: 29rpx;
  font-weight: 700;
  line-height: 1;
  box-shadow: 0 14rpx 28rpx rgba(197, 95, 83, 0.2);
}

.submit-button--disabled {
  background: #e8d9d4;
  color: #aa9b97;
  box-shadow: none;
}

.contact-section {
  margin-top: 34rpx;
}

.contact-section__label {
  display: block;
  margin: 0 2rpx 14rpx;
  color: #766864;
  font-size: 23rpx;
  font-weight: 700;
}

.contact-card {
  display: flex;
  min-height: 124rpx;
  padding: 24rpx 22rpx;
  align-items: center;
  border: 1rpx solid rgba(216, 114, 99, 0.14);
  background: linear-gradient(145deg, #fffdfa, #fff4ef);
}

.contact-card--pressed {
  opacity: 0.76;
}

.contact-card__icon {
  display: flex;
  width: 66rpx;
  height: 66rpx;
  flex: none;
  align-items: center;
  justify-content: center;
  border-radius: 21rpx;
  background: #f8ded5;
  color: #aa5d51;
}

.contact-card__copy {
  min-width: 0;
  flex: 1;
  margin-left: 18rpx;
}

.contact-card__title,
.contact-card__desc {
  display: block;
}

.contact-card__title {
  color: #493c39;
  font-size: 27rpx;
  font-weight: 750;
}

.contact-card__desc {
  margin-top: 7rpx;
  overflow: hidden;
  color: #8b7b77;
  font-size: 20rpx;
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.contact-card__action {
  display: flex;
  height: 54rpx;
  margin-left: 16rpx;
  padding: 0 18rpx;
  flex: none;
  align-items: center;
  justify-content: center;
  border-radius: 999rpx;
  background: #f6dfd7;
  color: #a85b50;
  font-size: 21rpx;
  font-weight: 700;
  line-height: 1;
}
</style>
