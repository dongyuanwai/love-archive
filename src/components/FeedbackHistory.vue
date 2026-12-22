<script setup lang="ts">
import { computed, getCurrentInstance, onMounted, onUnmounted, ref, watch } from 'vue'
import { replySuggestion, type FeedbackNote, type ReplyVersion, type SuggestionListItem } from '@/api/suggestions'
import AppIcon from '@/components/AppIcon.vue'
import { formatDateTime } from '@/utils/date'

type HistoryItem = FeedbackNote & Partial<Pick<SuggestionListItem, 'user'>>
const props = defineProps<{ notes: HistoryItem[]; admin?: boolean }>()
const emit = defineEmits<{
  seen: [item: ReplyVersion]
  'editor-change': [open: boolean]
  replied: [item: ReplyVersion & { reply: string }]
}>()
const editing = ref<FeedbackNote | null>(null)
watch(editing, note => emit('editor-change', !!note))
const draft = ref('')
const saving = ref(false)
const canSave = computed(() => !saving.value && Boolean(draft.value.trim()) && draft.value.trim() !== editing.value?.reply)
const edit = (note: FeedbackNote) => {
  editing.value = note
  draft.value = note.reply || ''
}
const close = () => {
  if (!saving.value) editing.value = null
}
const save = async () => {
  if (!editing.value || !canSave.value || !props.admin) return
  saving.value = true
  try {
    const result = await replySuggestion(editing.value.id, draft.value)
    emit('replied', result)
    editing.value = null
  } catch (error) {
    uni.showToast({ title: error instanceof Error ? error.message : '回复失败，请重试', icon: 'none' })
  } finally {
    saving.value = false
  }
}

const instance = getCurrentInstance()
const observers: UniNamespace.IntersectionObserver[] = []
const disconnect = () => observers.splice(0).forEach(observer => observer.disconnect())
const observeReplies = () => {
  disconnect()
  if (props.admin) return
  props.notes.forEach(({ id, repliedAt, readAt }, index) => {
    if (!repliedAt || readAt) return
    const observer = uni.createIntersectionObserver(instance?.proxy)
    observers.push(observer)
    observer.relativeToViewport().observe('#letter-' + index, ({ intersectionRatio }) => {
      if (intersectionRatio <= 0) return
      observer.disconnect()
      emit('seen', { id, repliedAt })
    })
  })
}
onMounted(observeReplies)
watch(() => props.notes, observeReplies, { flush: 'post' })
onUnmounted(disconnect)
</script>

<template>
  <view class="history">
    <view v-for="(note, index) in notes" :key="note.id" class="note card">
      <view v-if="admin" class="feedback-author">
        <image v-if="note.user?.avatarUrl" class="feedback-avatar feedback-avatar--image" :src="note.user.avatarUrl" mode="aspectFill" />
        <view v-else class="feedback-avatar">{{ note.user?.nickname.slice(0, 1) || '用' }}</view>
        <view class="feedback-author__copy">
          <text class="feedback-author__name">{{ note.user?.nickname || '用户' }}</text>
          <text class="feedback-time">{{ formatDateTime(note.createdAt) }}</text>
        </view>
        <view class="edit" role="button" hover-class="pressed" @tap="edit(note)">
          <AppIcon name="edit" :size="16" color="#a05043" />
          <text>{{ note.reply ? '修改回复' : '回复' }}</text>
        </view>
      </view>
      <text v-else class="note-head">{{ formatDateTime(note.createdAt) }}</text>
      <text class="message">{{ note.content }}</text>
      <view v-if="note.reply" :id="'letter-' + index" class="letter">
        <view class="signature">
          <AppIcon name="heart" :size="15" filled color="#c46557" />
          <text>开发者回复</text>
          <text v-if="note.repliedAt" class="reply-time">{{ formatDateTime(note.repliedAt) }}</text>
        </view>
        <text class="message">{{ note.reply }}</text>
      </view>
    </view>
    <view v-if="!notes.length" class="empty-state card">
      <text class="empty-state__title">还没有留言</text>
      <text class="empty-state__desc">在「反馈与建议」写下你的想法，之后就能在这里看回信。</text>
    </view>
    <view v-if="editing" class="editor-layer">
      <view class="backdrop" @touchmove.stop.prevent @tap="close" />
      <view class="editor">
        <text class="editor-title">{{ editing.reply ? '修改回复' : '回复反馈' }}</text>
        <text class="quote">{{ editing.content }}</text>
        <textarea v-model="draft" :disabled="saving" class="reply-input" placeholder="写一封回信…" confirm-type="return" :maxlength="1000" :cursor-spacing="28" />
        <view class="actions">
          <button class="secondary-button" :disabled="saving" @tap="close">取消</button>
          <button class="primary-button" :disabled="!canSave" :loading="saving" @tap="save">{{ editing.reply ? '保存修改' : '发送回复' }}</button>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.history { display: flex; flex-direction: column; gap: 22rpx; }
.note { padding: 24rpx 26rpx 28rpx; }
.feedback-author { display: flex; min-height: 66rpx; align-items: center; }
.feedback-avatar { display: flex; width: 66rpx; height: 66rpx; flex: none; overflow: hidden; align-items: center; justify-content: center; border-radius: 22rpx; background: linear-gradient(145deg,#f9c9a7,#efa989); color: #784a3e; font-size: 23rpx; font-weight: 750; }
.feedback-avatar--image { display: block; background: #f5ebe5; }
.feedback-author__copy { min-width: 0; flex: 1; margin-left: 16rpx; }
.feedback-author__name,.feedback-time { display: block; }
.feedback-author__name { overflow: hidden; color: #493d3a; font-size: 25rpx; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
.feedback-time { margin-top: 6rpx; color: #9a8b87; font-size: 19rpx; }
.feedback-author + .message { margin-top: 22rpx; font-size: 26rpx; }
.signature, .edit, .actions { display: flex; align-items: center; }
.note-head { display: block; color: #87736c; font-size: 22rpx; }
.message { display: block; margin-top: 14rpx; color: #493c39; line-height: 1.7; white-space: pre-wrap; word-break: break-all; }
.letter { position: relative; margin-top: 26rpx; padding: 22rpx 24rpx; border-radius: 18rpx; background: #fff3ee; }
.letter::before { content: ''; position: absolute; left: 32rpx; top: -10rpx; width: 24rpx; height: 24rpx; transform: rotate(45deg); background: #fff3ee; }
.signature { gap: 9rpx; color: #a35044; font-size: 24rpx; font-weight: 700; }
.reply-time { margin-left: auto; color: #91746b; font-size: 20rpx; font-weight: 400; }
.letter .message { margin-top: 10rpx; font-size: 26rpx; color: #704d44; }
.edit { flex: none; gap: 6rpx; min-height: 58rpx; margin-left: 14rpx; padding: 0 18rpx; border-radius: 30rpx; background: #fff0e9; font-size: 23rpx; color: #a05043; font-weight: 600; }
.pressed { opacity: .65; }
.editor-layer { position: fixed; z-index: 10; inset: 0; display: flex; align-items: center; justify-content: center; }
.backdrop { position: absolute; inset: 0; background: rgba(51, 30, 24, .38); }
.editor { position: relative; width: 90%; padding: 36rpx 30rpx 30rpx; border-radius: 32rpx; background: #fffbf8; }
.editor-title { display: block; text-align: center; font-size: 32rpx; font-weight: 700; }
.quote { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; word-break: break-all; margin: 24rpx 0; color: #806b63; font-size: 25rpx; }
.reply-input { display: block; width: 100%; height: 26vh; padding: 22rpx; border: 1rpx solid #efdcd5; border-radius: 20rpx; background: #fff; line-height: 1.6; overscroll-behavior-y: contain; }
.reply-input:focus { outline: 2rpx solid #c56757; }
.actions { margin-top: 28rpx; gap: 20rpx; }
.actions button { flex: 1; min-height: 84rpx; font-size: 28rpx; }
.actions button[disabled] { background: #eee4df; color: #98847e; box-shadow: none; }
</style>
