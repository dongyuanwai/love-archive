<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import { getMyProfile, updateMyProfile, uploadMyAvatar } from '@/api/users'
import { useArchiveStore } from '@/stores/archive'
import { isLocallyAuthenticated, redirectToLogin } from '@/utils/auth-navigation'
import { resolveAssetUrl } from '@/utils/assets'

const store = useArchiveStore()
const loading = ref(true)
const saving = ref(false)
const nickname = ref('')
const originalNickname = ref('')
const avatarUrl = ref('')
const avatarDraft = ref('')

const displayAvatar = computed(() => avatarDraft.value || avatarUrl.value)
const nicknameChanged = computed(() => nickname.value.trim() !== originalNickname.value)
const hasChanges = computed(() => Boolean(avatarDraft.value) || nicknameChanged.value)
const canSave = computed(() => Boolean(nickname.value.trim()) && hasChanges.value && !loading.value && !saving.value)

const loadProfile = async () => {
  loading.value = true
  try {
    const profile = await getMyProfile()
    nickname.value = profile.nickname
    originalNickname.value = profile.nickname
    avatarUrl.value = resolveAssetUrl(profile.avatarUrl)
    avatarDraft.value = ''
    store.updateUserProfile(profile.nickname, profile.avatarUrl || '')
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '个人资料加载失败',
      icon: 'none',
    })
  } finally {
    loading.value = false
  }
}

onLoad(() => {
  if (!isLocallyAuthenticated()) {
    redirectToLogin('profile')
    return
  }
  void loadProfile()
})

const onChooseAvatar = (event: { detail?: { avatarUrl?: string } }) => {
  avatarDraft.value = event.detail?.avatarUrl || ''
}

const saveProfile = async () => {
  const nextNickname = nickname.value.trim()
  if (!nextNickname) {
    uni.showToast({ title: '昵称不能为空', icon: 'none' })
    return
  }
  if (!canSave.value) return

  saving.value = true
  try {
    if (nextNickname !== originalNickname.value) {
      const profile = await updateMyProfile(nextNickname)
      nickname.value = profile.nickname
      originalNickname.value = profile.nickname
      avatarUrl.value = resolveAssetUrl(profile.avatarUrl) || avatarUrl.value
      store.updateUserProfile(profile.nickname, profile.avatarUrl || avatarUrl.value)
    }
    if (avatarDraft.value) {
      const profile = await uploadMyAvatar(avatarDraft.value)
      nickname.value = profile.nickname
      originalNickname.value = profile.nickname
      avatarUrl.value = resolveAssetUrl(profile.avatarUrl) || avatarUrl.value
      avatarDraft.value = ''
      store.updateUserProfile(profile.nickname, profile.avatarUrl || avatarUrl.value)
    }
    uni.showToast({ title: '个人信息已保存', icon: 'success' })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '个人信息保存失败',
      icon: 'none',
      duration: 2500,
    })
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <view class="page-shell profile-edit-page">
    <view class="profile-edit-head">
      <text class="eyebrow">PERSONAL PROFILE</text>
      <text class="profile-edit-head__title">这是你的心情身份</text>
      <text class="profile-edit-head__desc">新的头像和昵称，会同步展示在心情、评论和你们的共同存档中。</text>
    </view>

    <view v-if="loading" class="profile-card card profile-card--loading" aria-label="正在加载个人信息">
      <view class="skeleton-block skeleton-avatar" />
      <view class="skeleton-block skeleton-line skeleton-line--tip" />
      <view class="skeleton-field">
        <view class="skeleton-block skeleton-line skeleton-line--label" />
        <view class="skeleton-block skeleton-line skeleton-line--value" />
      </view>
    </view>

    <view v-else class="profile-card card">
      <button class="avatar-picker" open-type="chooseAvatar" aria-label="修改头像" @chooseavatar="onChooseAvatar">
        <image v-if="displayAvatar" class="avatar-picker__image" :src="displayAvatar" mode="aspectFill" />
        <view v-else class="avatar-picker__fallback">{{ nickname.slice(-1) || '我' }}</view>
        <view class="avatar-picker__edit"><AppIcon name="edit" :size="18" color="#ffffff" /></view>
      </button>
      <text class="avatar-tip">点击头像即可更换</text>

      <view class="form-divider" />
      <view class="nickname-field">
        <text class="nickname-field__label">昵称</text>
        <input
          v-model="nickname"
          class="nickname-field__input"
          type="nickname"
          maxlength="64"
          placeholder="请填写你的昵称"
          confirm-type="done"
          @confirm="saveProfile"
        />
        <text class="nickname-field__count">{{ nickname.length }}/64</text>
      </view>
      <text class="field-tip">昵称会展示给与你绑定的对象，也会出现在你发布的内容中。</text>
    </view>

    <view
      class="save-action"
      :class="{ 'save-action--disabled': !canSave }"
      :aria-disabled="!canSave"
      @tap="saveProfile"
    >
      <text>{{ saving ? '正在保存…' : '保存个人信息' }}</text>
    </view>
  </view>
</template>

<style scoped lang="scss">
.profile-edit-page { min-height: 100vh; padding-bottom: calc(52rpx + env(safe-area-inset-bottom)); }
.profile-edit-head { padding: 12rpx 2rpx 36rpx; }
.profile-edit-head__title,
.profile-edit-head__desc { display: block; }
.profile-edit-head__title { margin-top: 18rpx; color: #3f3533; font-size: 44rpx; font-weight: 750; }
.profile-edit-head__desc { margin-top: 14rpx; color: #817471; font-size: 23rpx; line-height: 1.7; }
.profile-card { padding: 40rpx 28rpx 32rpx; }
.avatar-picker { position: relative; display: flex; width: 154rpx; height: 154rpx; margin: 0 auto; padding: 0; overflow: visible; align-items: center; justify-content: center; border-radius: 48rpx; background: transparent; line-height: 1; }
.avatar-picker::after { border: 0; }
.avatar-picker__image,
.avatar-picker__fallback { display: flex; width: 154rpx; height: 154rpx; overflow: hidden; align-items: center; justify-content: center; border: 4rpx solid rgba(255, 255, 255, .96); border-radius: 48rpx; background: linear-gradient(145deg, #f9c9a7, #efa989); box-shadow: 0 16rpx 34rpx rgba(119, 79, 68, .14); color: #784a3e; font-size: 48rpx; font-weight: 750; box-sizing: border-box; }
.avatar-picker__image { object-fit: cover; }
.avatar-picker__edit { position: absolute; right: -8rpx; bottom: -8rpx; display: flex; width: 54rpx; height: 54rpx; align-items: center; justify-content: center; border: 5rpx solid #fff; border-radius: 50%; background: #cd7869; box-shadow: 0 8rpx 18rpx rgba(137, 77, 66, .22); }
.avatar-tip { display: block; margin-top: 20rpx; color: #9a8984; font-size: 21rpx; text-align: center; }
.form-divider { height: 1rpx; margin: 36rpx 0 10rpx; background: #f0e5df; }
.nickname-field { display: flex; min-height: 94rpx; align-items: center; }
.nickname-field__label { width: 94rpx; flex: none; color: #4d403d; font-size: 26rpx; font-weight: 700; }
.nickname-field__input { min-width: 0; height: 94rpx; flex: 1; color: #3f3533; font-size: 27rpx; }
.nickname-field__count { margin-left: 14rpx; color: #ae9e99; font-size: 19rpx; }
.field-tip { display: block; padding-top: 20rpx; border-top: 1rpx solid #f3ebe6; color: #958681; font-size: 21rpx; line-height: 1.65; }
.save-action { display: flex; height: 92rpx; margin-top: 28rpx; align-items: center; justify-content: center; border-radius: 27rpx; background: #ce7768; box-shadow: 0 14rpx 28rpx rgba(187, 101, 87, .18); color: #fff; font-size: 28rpx; font-weight: 700; line-height: 1; }
.save-action--disabled { opacity: .48; box-shadow: none; }
.profile-card--loading { pointer-events: none; }
.skeleton-block { overflow: hidden; background: linear-gradient(100deg, #f3e6e4 20%, #fbeeed 42%, #f3e6e4 64%); background-size: 220% 100%; animation: skeleton-shimmer 1.35s ease-in-out infinite; }
.skeleton-avatar { width: 154rpx; height: 154rpx; margin: 0 auto; border-radius: 48rpx; }
.skeleton-line { border-radius: 999rpx; }
.skeleton-line--tip { width: 174rpx; height: 21rpx; margin: 20rpx auto 0; }
.skeleton-field { display: flex; margin-top: 46rpx; padding-top: 38rpx; align-items: center; border-top: 1rpx solid #f0e5df; }
.skeleton-line--label { width: 70rpx; height: 26rpx; }
.skeleton-line--value { width: 250rpx; height: 28rpx; margin-left: 32rpx; }
@keyframes skeleton-shimmer { to { background-position: -220% 0; } }
@media (prefers-reduced-motion: reduce) { .skeleton-block { animation: none; } }
</style>
