<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import MoodMark from '@/components/MoodMark.vue'
import ReceivedReaction from '@/components/ReceivedReaction.vue'
import { useMessageNoticesStore } from '@/stores/message-notices'
import { useArchiveStore } from '@/stores/archive'
import { formatDateTime, formatRecordDate } from '@/utils/date'
import { deleteMood, getMoodDetail } from '@/api/moods'
import { addReaction, removeReaction } from '@/api/reactions'
import { createComment, deleteComment as requestDeleteComment, editComment as requestEditComment } from '@/api/comments'
import { useAppShare } from '@/utils/share'

useAppShare()

const store = useArchiveStore()
const messageNotices = useMessageNoticesStore()
const recordId = ref('')
const comment = ref('')
const editingCommentId = ref('')
const editingComment = ref('')
const record = computed(() => store.recordById(recordId.value))
const detailLoading = ref(true)
const detailRefreshing = ref(false)
const detailError = ref('')
const reactionLoading = ref(false)
const commentSaving = ref(false)
const commentDeletingId = ref('')
const deletingRecord = ref(false)
const hasReceivedReaction = computed(() => !detailError.value && record.value?.authorId === 'me'
  && record.value.visibility === 'partner' && Boolean(store.activeRelationship)
  && record.value.relationshipId === store.activeRelationship?.id
  && (record.value.mood === 'happy' ? record.value.likedByPartner : record.value.huggedByPartner))

const previewImages = (index: number) => {
  const urls = record.value?.images.map((image) => image.url).filter(Boolean) || []
  if (!urls.length) return
  uni.previewImage({
    current: urls[index] || urls[0],
    urls,
  })
}

const loadDetail = async () => {
  if (!recordId.value) {
    detailError.value = '缺少心情记录 ID'
    detailLoading.value = false
    return
  }
  const isInitialLoad = !record.value
  detailLoading.value = isInitialLoad
  detailRefreshing.value = !isInitialLoad
  detailError.value = ''
  try {
    store.upsertRecord(await getMoodDetail(recordId.value, store.user.id))
    void messageNotices.markRecordRead(recordId.value).catch(() => {
      // 已读同步失败不应阻塞心情详情展示，下次进入消息页会重新加载状态。
    })
  } catch (error) {
    detailError.value = error instanceof Error ? error.message : '心情详情加载失败'
  } finally {
    detailLoading.value = false
    detailRefreshing.value = false
  }
}

onLoad((query) => {
  recordId.value = String(query?.id || '')
  void loadDetail()
})

const submitComment = async () => {
  if (!comment.value.trim()) return
  commentSaving.value = true
  try {
    await createComment(recordId.value, comment.value)
    comment.value = ''
    await loadDetail()
    uni.showToast({ title: '回应已送达', icon: 'none' })
  } catch (error) {
    uni.showToast({ title: error instanceof Error ? error.message : '评论发送失败', icon: 'none' })
  } finally {
    commentSaving.value = false
  }
}

const startEditComment = (commentId: string, content: string) => {
  editingCommentId.value = commentId
  editingComment.value = content
}

const cancelEditComment = () => {
  editingCommentId.value = ''
  editingComment.value = ''
}

const saveComment = async (commentId: string) => {
  if (!editingComment.value.trim()) {
    uni.showToast({ title: '评论内容不能为空', icon: 'none' })
    return
  }
  commentSaving.value = true
  try {
    await requestEditComment(commentId, editingComment.value)
    await loadDetail()
    cancelEditComment()
    uni.showToast({ title: '评论已更新', icon: 'none' })
  } catch (error) {
    uni.showToast({ title: error instanceof Error ? error.message : '评论修改失败', icon: 'none' })
  } finally {
    commentSaving.value = false
  }
}

const removeComment = (commentId: string) => {
  uni.showModal({
    title: '删除这条评论？',
    content: '删除后无法恢复，只会删除你自己的这条评论。',
    confirmText: '删除',
    confirmColor: '#c9574d',
    success: async (result) => {
      if (!result.confirm || commentDeletingId.value) return
      commentDeletingId.value = commentId
      try {
        await requestDeleteComment(commentId)
        if (editingCommentId.value === commentId) cancelEditComment()
        await loadDetail()
        uni.showToast({ title: '评论已删除', icon: 'success' })
      } catch (error) {
        uni.showToast({ title: error instanceof Error ? error.message : '评论删除失败', icon: 'none' })
      } finally {
        commentDeletingId.value = ''
      }
    },
  })
}

const openEditMood = () => {
  if (!record.value || record.value.authorId !== 'me' || deletingRecord.value) return
  uni.navigateTo({ url: `/pages/create/index?id=${encodeURIComponent(record.value.id)}` })
}

const removeMood = () => {
  if (!record.value || record.value.authorId !== 'me' || deletingRecord.value) return
  uni.showModal({
    title: '删除这条心情？',
    content: '删除后，对方也将无法查看，相关评论、回应和照片会一并删除，且无法恢复。',
    confirmText: '删除',
    confirmColor: '#c9574d',
    success: async (result) => {
      if (!result.confirm || deletingRecord.value) return
      deletingRecord.value = true
      try {
        await deleteMood(recordId.value)
        store.removeRecord(recordId.value)
        uni.showToast({ title: '心情已删除', icon: 'success' })
        uni.switchTab({ url: '/pages/index/index' })
      } catch (error) {
        uni.showToast({ title: error instanceof Error ? error.message : '心情删除失败', icon: 'none' })
        deletingRecord.value = false
      }
    },
  })
}

const toggleReaction = async () => {
  if (!record.value || reactionLoading.value) return
  if (record.value.authorId === 'me') {
    uni.showToast({ title: '这是你自己的心情', icon: 'none' })
    return
  }
  reactionLoading.value = true
  try {
    const active = record.value.mood === 'happy' ? record.value.likedByPartner : record.value.huggedByPartner
    if (active) await removeReaction(record.value.id)
    else await addReaction(record.value.id)
    await loadDetail()
  } catch (error) {
    uni.showToast({ title: error instanceof Error ? error.message : '回应失败', icon: 'none' })
  } finally {
    reactionLoading.value = false
  }
}
</script>

<template>
  <view v-if="detailLoading" class="page-shell">
    <view class="empty-state card"><LoadingIndicator text="正在打开这份心情…" /></view>
  </view>
  <view v-else-if="record" class="page-shell detail-page">
    <LoadingIndicator v-if="detailRefreshing && !reactionLoading && !commentSaving && !commentDeletingId && !deletingRecord" class="detail-sync" text="正在同步心情详情" compact />
    <view class="detail-card card" :class="`detail-card--${record.mood}`">
      <view class="detail-card__top">
        <view class="author">
          <view class="avatar" :class="{ 'avatar--partner': record.authorId === 'partner' }"><image v-if="record.authorAvatarUrl || (record.authorId === 'me' && store.user.avatarUrl)" class="avatar__image" :src="record.authorAvatarUrl || store.user.avatarUrl" mode="aspectFill" /><text v-else>{{ record.authorName.slice(-1) }}</text></view>
          <view><text class="author__name">{{ record.authorName }}</text><text class="record-time">{{ record.isBackfilled ? formatRecordDate(record.recordDate) : formatDateTime(record.createdAt) }}</text></view>
        </view>
        <view v-if="record.authorId === 'me'" class="record-owner-actions">
          <view class="record-owner-action" :class="{ 'record-owner-action--disabled': deletingRecord }" hover-class="record-owner-action--hover" role="button" aria-label="编辑心情" @tap="openEditMood">
            <AppIcon name="edit" :size="16" />
            <text>编辑</text>
          </view>
          <view class="record-owner-action record-owner-action--delete" :class="{ 'record-owner-action--disabled': deletingRecord }" hover-class="record-owner-action--hover" role="button" aria-label="删除心情" @tap="removeMood">
            <AppIcon name="trash" :size="16" />
            <text>{{ deletingRecord ? '删除中' : '删除' }}</text>
          </view>
        </view>
      </view>
      <view class="mood-center">
        <MoodMark :mood="record.mood" size="large" />
        <text class="mood-center__label">{{ record.mood === 'happy' ? '开心' : '难过' }} · {{ record.emotion }}</text>
        <text v-if="record.isBackfilled" class="backfill">补记时间：{{ formatDateTime(record.createdAt) }}</text>
      </view>
      <text class="detail-content">{{ record.content }}</text>
      <view
        v-if="record.images.length"
        class="detail-images"
        :class="`detail-images--${record.images.length}`"
      >
        <image
          v-for="(image, index) in record.images"
          :key="image.id"
          class="detail-image"
          :src="image.url"
          mode="aspectFill"
          @tap.stop="previewImages(index)"
        />
      </view>
      <view class="visibility"><AppIcon :name="record.visibility === 'private' ? 'lock' : 'heart'" :size="14" /><text>{{ record.visibility === 'private' ? '仅自己可见' : `我和 ${store.activeRelationship?.partnerName || 'TA'} 可见` }}</text></view>
    </view>

    <view v-if="hasReceivedReaction" class="received-reaction">
      <ReceivedReaction :mood="record.mood" :partner-name="store.activeRelationship?.partnerName || 'TA'" />
    </view>

    <view v-if="record.authorId === 'partner'" class="reaction-card card">
      <button
        class="reaction"
        :class="[
          `reaction--${record.mood}`,
          { active: record.mood === 'happy' ? record.likedByPartner : record.huggedByPartner },
        ]"
        :loading="reactionLoading"
        :disabled="reactionLoading"
        @tap="toggleReaction"
      >
        <view class="reaction__icon">
          <AppIcon
            :name="record.mood === 'happy' ? 'heart' : 'hug'"
            :size="24"
            :filled="record.mood === 'happy' && record.likedByPartner"
          />
        </view>
        <view class="reaction__copy">
          <text class="reaction__title" v-if="record.mood === 'happy'">{{ record.likedByPartner ? '已为你开心' : '为你开心' }}</text>
          <text class="reaction__title" v-else>{{ record.huggedByPartner ? '已给你抱抱' : '给你一个抱抱' }}</text>
          <text class="reaction__desc">{{ record.mood === 'happy' ? '一起收藏这份快乐' : '我在这里陪着你' }}</text>
        </view>
      </button>
    </view>

    <view class="response-heading">
      <text class="response-heading__title">温柔回应</text>
      <text class="comment-count">{{ record.comments.length ? `已有 ${record.comments.length} 条评论` : '暂无评论' }}</text>
    </view>
    <view v-if="record.comments.length" class="comments card">
      <view v-for="item in record.comments" :key="item.id" class="comment-item">
        <view class="comment-avatar"><image v-if="item.authorAvatarUrl || (item.authorId === 'me' && store.user.avatarUrl)" class="avatar__image" :src="item.authorAvatarUrl || store.user.avatarUrl" mode="aspectFill" /><text v-else>{{ item.authorName.slice(-1) }}</text></view>
        <view class="comment-body">
          <view class="comment-meta">
            <text>{{ item.authorName }}</text>
            <view class="comment-meta__actions">
              <text>{{ formatDateTime(item.createdAt) }}</text>
              <text v-if="item.isEdited" class="edited-tag">已编辑</text>
              <view v-if="item.authorId === 'me' && editingCommentId !== item.id" class="comment-owner-actions">
                <view class="comment-action" hover-class="comment-action--hover" @tap="startEditComment(item.id, item.content)">编辑</view>
                <view
                  class="comment-action comment-action--delete"
                  :class="{ 'comment-action--disabled': Boolean(commentDeletingId) }"
                  hover-class="comment-action--hover"
                  @tap="removeComment(item.id)"
                >{{ commentDeletingId === item.id ? '删除中' : '删除' }}</view>
              </view>
            </view>
          </view>
          <view v-if="editingCommentId === item.id" class="comment-editor">
            <input v-model="editingComment" class="comment-editor__input" maxlength="200" focus />
            <view class="comment-editor__actions">
              <button class="comment-editor__cancel" @tap="cancelEditComment">取消</button>
              <button class="comment-editor__save" :class="{ disabled: !editingComment.trim() }" :loading="commentSaving" :disabled="commentSaving" @tap="saveComment(item.id)">保存</button>
            </view>
          </view>
          <text v-else class="comment-text">{{ item.content }}</text>
        </view>
      </view>
    </view>
    <view v-else class="empty-comments card"><text>还没有回应</text><text class="muted">一句“我在”，也能让心情被接住。</text></view>

    <view v-if="record.allowComments && record.visibility === 'partner'" class="comment-box card">
      <input v-model="comment" class="comment-input" maxlength="200" placeholder="写一句温柔的回应……" />
      <button class="send-button" :class="{ disabled: !comment.trim() }" :loading="commentSaving" :disabled="commentSaving" @tap="submitComment">发送</button>
    </view>
    <view v-else class="comments-closed"><AppIcon name="lock" :size="14" /><text>{{ record.visibility === 'private' ? '私密记录只有自己能看到' : '这条记录已关闭评论' }}</text></view>
  </view>
  <view v-else class="page-shell"><view class="empty-state card"><text class="empty-state__title">记录暂时无法查看</text><text class="empty-state__desc">{{ detailError || '请返回心情存档后重新进入。' }}</text><button class="detail-retry" @tap="loadDetail">重新加载</button></view></view>
</template>

<style scoped lang="scss">
.received-reaction { margin-top: 24rpx; }
.detail-card { padding: 30rpx; }
.detail-sync { margin-bottom: 10rpx; }
.detail-card--happy { background: linear-gradient(145deg, #fff, #fff3e9); }
.detail-card--sad { background: linear-gradient(145deg, #fff, #eef4fa); }
.detail-card__top, .author, .visibility, .reaction-card, .reaction, .comment-meta, .comment-box, .comments-closed { display: flex; align-items: center; }
.detail-card__top { justify-content: space-between; }
.author { gap: 16rpx; }
.record-owner-actions { display: flex; flex: none; align-items: center; gap: 10rpx; margin-left: 16rpx; }
.record-owner-action { display: flex; min-height: 54rpx; padding: 0 15rpx; align-items: center; justify-content: center; gap: 6rpx; box-sizing: border-box; border-radius: 16rpx; background: rgba(255, 255, 255, .72); color: #8d625a; font-size: 20rpx; line-height: 1; }
.record-owner-action--delete { background: rgba(255, 240, 237, .82); color: #bd5147; }
.record-owner-action--hover { opacity: .72; }
.record-owner-action--disabled { opacity: .45; }
.avatar { display: flex; width: 70rpx; height: 70rpx; align-items: center; justify-content: center; border-radius: 24rpx; background: #f8c6a5; color: #7a4738; font-weight: 700; }
.avatar--partner { background: #cadbea; color: #4f6880; }
.avatar__image { display: block; width: 100%; height: 100%; border-radius: inherit; }
.author__name, .record-time { display: block; }
.author__name { font-weight: 700; }
.record-time { margin-top: 6rpx; color: #968783; font-size: 22rpx; }
.mood-center { display: flex; flex-direction: column; align-items: center; margin: 40rpx 0 32rpx; }
.mood-center__label { margin-top: 17rpx; font-size: 31rpx; font-weight: 750; }
.backfill { margin-top: 7rpx; color: #998985; font-size: 21rpx; }
.detail-content { display: block; font-size: 31rpx; line-height: 1.9; }
.detail-images { display: grid; gap: 11rpx; margin-top: 26rpx; overflow: hidden; border-radius: 23rpx; }
.detail-images--1 { height: 560rpx; grid-template-columns: 1fr; }
.detail-images--2 { height: 340rpx; grid-template-columns: repeat(2, 1fr); }
.detail-images--3 { height: 400rpx; grid-template-columns: 1.35fr 1fr; grid-template-rows: repeat(2, 1fr); }
.detail-images--3 .detail-image:first-child { grid-row: 1 / 3; }
.detail-image { display: block; width: 100%; height: 100%; background: #f4eae5; }
.visibility { gap: 7rpx; margin-top: 28rpx; color: #8e7e7a; font-size: 22rpx; }
.reaction-card { margin-top: 22rpx; padding: 12rpx; }
.reaction { gap: 14rpx; min-height: 84rpx; padding: 0 18rpx; justify-content: flex-start; border-radius: 19rpx; background: #fff5ef; color: #8d554c; text-align: left; }
.reaction--sad { background: #eef4f8; color: #5e7890; }
.reaction__icon { display: flex; width: 54rpx; height: 54rpx; flex: none; align-items: center; justify-content: center; border-radius: 17rpx; background: #ffe8dc; }
.reaction--sad .reaction__icon { background: #dfeaf3; }
.reaction__copy { flex: 1; }
.reaction__title, .reaction__desc { display: block; }
.reaction__title { font-size: 24rpx; font-weight: 700; }
.reaction__desc { margin-top: 4rpx; color: #8b7a75; font-size: 19rpx; font-weight: 400; }
.reaction--sad .reaction__desc { color: #71879a; }
.reaction.active { background: #ffece3; color: #b85449; }
.reaction--sad.active { background: #e2edf5; color: #55758f; }
.response-heading { display: flex; min-height: 56rpx; margin: 52rpx 4rpx 24rpx; align-items: center; justify-content: space-between; }
.response-heading__title { color: #3d3331; font-size: 34rpx; font-weight: 700; line-height: 1.3; }
.comment-count { flex: none; margin-left: 20rpx; color: #ad7167; font-size: 22rpx; line-height: 1.3; }
.comments { padding: 8rpx 26rpx; }
.comment-item { display: flex; gap: 16rpx; padding: 24rpx 0; border-bottom: 1rpx solid #f1e9e4; }
.comment-item:last-child { border-bottom: 0; }
.comment-avatar { display: flex; width: 58rpx; height: 58rpx; flex: none; align-items: center; justify-content: center; border-radius: 20rpx; background: #f2ded2; color: #885b50; font-size: 23rpx; font-weight: 700; }
.comment-body { flex: 1; }
.comment-meta { justify-content: space-between; color: #72625f; font-size: 23rpx; font-weight: 650; }
.comment-meta__actions { display: flex; align-items: center; gap: 14rpx; }
.comment-meta__actions > text { color: #aa9b97; font-size: 19rpx; font-weight: 400; }
.edited-tag { color: #9b8883 !important; }
.comment-owner-actions { display: flex; align-items: center; gap: 8rpx; }
.comment-action { display: flex; min-width: 68rpx; min-height: 52rpx; padding: 0 12rpx; align-items: center; justify-content: center; box-sizing: border-box; border-radius: 15rpx; background: #f8f1ec; color: #9b5f56; font-size: 20rpx; font-weight: 500; line-height: 1; }
.comment-action--delete { background: #fff1ef; color: #bd5147; }
.comment-action--hover { opacity: .72; }
.comment-action--disabled { opacity: .45; }
.comment-text { display: block; margin-top: 10rpx; line-height: 1.65; }
.comment-editor { margin-top: 14rpx; padding: 14rpx; border-radius: 18rpx; background: #fbf6f2; }
.comment-editor__input { min-height: 72rpx; padding: 0 18rpx; border: 1rpx solid #e7d8d0; border-radius: 16rpx; background: #fff; }
.comment-editor__actions { display: flex; gap: 16rpx; justify-content: flex-end; margin-top: 14rpx; }
.comment-editor__cancel, .comment-editor__save { min-width: 120rpx; min-height: 70rpx; border-radius: 18rpx; font-size: 22rpx; }
.comment-editor__cancel { border: 1rpx solid #eadbd2; background: #fff; color: #786b67; }
.comment-editor__save { background: #d87263; color: #fff; font-weight: 700; }
.comment-editor__save.disabled { opacity: .45; }
.empty-comments { padding: 38rpx; text-align: center; }
.empty-comments text { display: block; }
.empty-comments .muted { margin-top: 9rpx; font-size: 23rpx; }
.comment-box { gap: 15rpx; margin-top: 22rpx; padding: 16rpx 16rpx 16rpx 24rpx; }
.comment-input { flex: 1; min-height: 70rpx; }
.send-button { min-width: 110rpx; min-height: 64rpx; border-radius: 20rpx; background: #d87263; color: #fff; font-size: 24rpx; font-weight: 700; }
.send-button.disabled { opacity: .45; }
.comments-closed { gap: 8rpx; justify-content: center; margin-top: 24rpx; color: #9b8c88; font-size: 22rpx; }
.detail-retry { display: flex; min-height: 72rpx; margin: 22rpx auto 0; padding: 0 28rpx; align-items: center; justify-content: center; border-radius: 20rpx; background: #d87263; color: #fff; font-size: 23rpx; font-weight: 700; line-height: 1; }
</style>
