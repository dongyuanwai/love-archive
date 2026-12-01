<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import { useArchiveStore } from '@/stores/archive'
import { loginWithWechat as requestWechatLogin } from '@/api/auth'
import type { LoginUser } from '@/api/auth'
import { updateMyProfile, uploadMyAvatar } from '@/api/users'
import { DEV_WECHAT_USER, USE_DEV_WECHAT_LOGIN } from '@/config/env'
import type { LoginTarget } from '@/utils/auth-navigation'
import { useAppShare } from '@/utils/share'

useAppShare()

const store = useArchiveStore()
const loginLoading = ref(false)
const agreed = ref(false)
const privacyVisible = ref(false)
const previewPolicy = import.meta.env.DEV
const avatarPath = ref('')
const nickname = ref('')
const loginStep = ref<'identity' | 'profile'>('identity')
const pendingUser = ref<LoginUser | null>(null)
const target = ref<LoginTarget>('archive')
const returnBack = ref(false)
const canLogin = computed(() => Boolean(avatarPath.value && nickname.value.trim()) && !loginLoading.value)

onLoad((query) => {
  const requestedTarget = String(query?.target || 'archive') as LoginTarget
  if (['archive', 'create', 'anniversary', 'anniversaryEdit', 'insights', 'profile', 'binding', 'suggestion', 'suggestionAdmin'].includes(requestedTarget)) target.value = requestedTarget
  returnBack.value = String(query?.back || '') === '1'
})

const continueToTarget = () => {
  if (returnBack.value && getCurrentPages().length > 1) {
    uni.navigateBack()
    return
  }
  if (target.value === 'create') {
    uni.redirectTo({ url: '/pages/create/index' })
    return
  }
  if (target.value === 'anniversaryEdit') {
    uni.redirectTo({ url: '/pages/anniversary/edit' })
    return
  }
  if (target.value === 'binding') {
    uni.redirectTo({ url: '/pages/binding/index' })
    return
  }
  if (target.value === 'suggestion') {
    uni.redirectTo({ url: '/pages/suggestion/index' })
    return
  }
  if (target.value === 'suggestionAdmin') {
    uni.redirectTo({ url: '/pages/suggestion/list' })
    return
  }
  const tabPaths: Record<Exclude<LoginTarget, 'create' | 'anniversaryEdit' | 'binding' | 'suggestion' | 'suggestionAdmin'>, string> = {
    archive: '/pages/index/index',
    anniversary: '/pages/anniversary/index',
    insights: '/pages/insights/index',
    profile: '/pages/profile/index',
  }
  uni.switchTab({ url: tabPaths[target.value] })
}

const getWechatCode = () => new Promise<string>((resolve, reject) => {
  uni.login({
    provider: 'weixin',
    success: (result) => result.code ? resolve(result.code) : reject(new Error('未获取到微信登录凭证')),
    fail: () => reject(new Error('未能完成微信登录')),
  })
})

const onChooseAvatar = (event: { detail?: { avatarUrl?: string } }) => {
  avatarPath.value = event.detail?.avatarUrl || ''
}

const finishLogin = (user: LoginUser) => {
  if (!store.completeWechatLogin(user.nickname, user.avatarUrl || '', user.id)) {
    throw new Error('登录资料保存失败')
  }
  uni.showToast({ title: '微信登录成功', icon: 'success' })
  setTimeout(continueToTarget, 350)
}

const loginWithWechat = async () => {
  if (!agreed.value || loginLoading.value) return
  loginLoading.value = true
  try {
    const wechatCode = await getWechatCode()
    const loginCode = USE_DEV_WECHAT_LOGIN
      ? `dev:${DEV_WECHAT_USER}`
      : wechatCode
    const result = await requestWechatLogin(loginCode)
    if (result.requiresProfile) {
      pendingUser.value = result.user
      nickname.value = result.user.nickname === '微信用户' ? '' : result.user.nickname
      loginStep.value = 'profile'
      return
    }
    finishLogin(result.user)
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '登录失败，请稍后重试',
      icon: 'none',
      duration: 2500,
    })
  } finally {
    loginLoading.value = false
  }
}

const changeConsent = (event: { detail: { value: string[] } }) => {
  if (!loginLoading.value) agreed.value = event.detail.value.includes('agree')
}

const acceptPrivacy = () => {
  agreed.value = true
  privacyVisible.value = false
}

const openPrivacy = () => {
  if (previewPolicy) {
    privacyVisible.value = true
    return
  }
  const unavailable = () => {
    uni.showToast({ title: '隐私政策暂时无法打开，请稍后再试', icon: 'none' })
  }
  if (typeof uni.openPrivacyContract !== 'function') return unavailable()
  uni.openPrivacyContract({ fail: unavailable })
}

const completeRegistration = async () => {
  if (!avatarPath.value || !nickname.value.trim() || !pendingUser.value) return
  loginLoading.value = true
  try {
    await updateMyProfile(nickname.value.trim())
    const profile = await uploadMyAvatar(avatarPath.value)
    finishLogin({
      ...pendingUser.value,
      nickname: profile.nickname,
      avatarUrl: profile.avatarUrl,
    })
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : '资料保存失败，请稍后重试',
      icon: 'none',
      duration: 2500,
    })
  } finally {
    loginLoading.value = false
  }
}
</script>

<template>
  <view class="page-shell login-page">
    <view class="login-head">
      <text class="eyebrow">WELCOME</text>
      <text class="login-head__title">欢迎来到爱恋存档</text>
      <text class="login-head__desc">{{ loginStep === 'identity' ? '用微信身份安全登录，继续你的心情存档。' : '第一次见面，请先设置你的头像和昵称。' }}</text>
    </view>

    <view v-if="loginStep === 'identity'" class="login-card card">
      <view class="login-mark">
        <AppIcon name="heart" :size="34" filled />
      </view>
      <text class="login-card__title">微信安全登录</text>
      <text class="login-card__desc">已注册用户会直接读取保存的头像和昵称，无需重复设置。</text>
      <button class="login-button" :loading="loginLoading" :disabled="!agreed || loginLoading" @tap="loginWithWechat">微信登录</button>
      <text class="login-tip">首次登录后，再完善你的心情身份。</text>
    </view>

    <view v-else class="login-card card">
      <text class="login-card__title">创建你的心情身份</text>
      <text class="login-card__desc">头像和昵称会展示在你和对象共同的心情存档中。</text>

      <button class="avatar-picker" open-type="chooseAvatar" @chooseavatar="onChooseAvatar">
        <image v-if="avatarPath" class="avatar-picker__image" :src="avatarPath" mode="aspectFill" />
        <view v-else class="avatar-picker__empty">
          <view class="avatar-picker__icon"><AppIcon name="heart" :size="28" /></view>
          <text class="avatar-picker__label">选择头像</text>
        </view>
      </button>

      <view class="nickname-field">
        <text class="nickname-field__label">昵称</text>
        <input
          v-model="nickname"
          class="nickname-field__input"
          type="nickname"
          maxlength="64"
          placeholder="请填写你的昵称"
          confirm-type="done"
        />
      </view>

      <button class="login-button" :loading="loginLoading" :disabled="!canLogin" @tap="completeRegistration">完成注册</button>
      <text class="login-tip">登录后仍可在“我的”页面修改昵称。</text>
    </view>

    <view v-if="loginStep === 'identity'" class="agreements">
      <checkbox-group @change="changeConsent">
        <label class="consent-label">
          <checkbox value="agree" :checked="agreed" :disabled="loginLoading" color="#b65f52" />
          <text>我已阅读并同意</text>
        </label>
      </checkbox-group>
      <text class="agreement-link" role="button" @tap="openPrivacy">《隐私政策》</text>
    </view>
    <view v-if="previewPolicy && privacyVisible" class="policy-overlay">
      <view class="policy-dialog" role="dialog" aria-label="爱恋存档隐私政策">
        <view class="policy-header"><text>爱恋存档隐私政策</text></view>
        <scroll-view class="policy-body" scroll-y>
          <view class="policy-copy">
            <text class="policy-heading">微信登录与个人资料</text>
            <text>你主动同意并点击登录后，我们使用微信登录凭证获取本小程序的用户标识 OpenID，以识别账号并找回你的记录。微信返回 UnionID 时，我们也会保存。首次注册时，你选择的头像和填写的昵称用于标明记录和互动的作者。</text>
            <text class="policy-heading">心情与照片</text>
            <text>我们保存你提交的心情文字、情绪、照片、记录日期和提交时间，用于展示心情卡片、情绪日历和时光轴。添加配图、封面或小事照片时，我们处理你为该功能选中或拍摄并提交的图片。</text>
            <text class="policy-heading">伴侣可以看到什么</text>
            <text>绑定后，我们保存你们的绑定关系。「仅自己可见」的心情只有你能查看。选择双方可见时，当前绑定的伴侣可以查看这段关系中对其可见的记录。评论和回应会关联到对应记录。</text>
            <text class="policy-heading">重要日子与提醒</text>
            <text>你填写的名称、日期和提醒设置用于展示重要日子。你选择订阅后，我们通过微信发送对应提醒。</text>
            <text class="policy-heading">查看与修改</text>
            <text>你可以在「我的」中修改个人资料，也可以打开自己的心情记录，查看、编辑或删除内容。</text>
          </view>
        </scroll-view>
        <view class="policy-actions">
          <view class="policy-action" role="button" hover-class="policy-action--pressed" @tap="privacyVisible = false">取消</view>
          <view class="policy-action policy-action--agree" role="button" hover-class="policy-action--pressed" @tap="acceptPrivacy">同意</view>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.login-page { padding-top: 32rpx; }
.login-head { padding: 10rpx 4rpx 42rpx; }
.login-head__title { display: block; margin-top: 18rpx; font-size: 48rpx; font-weight: 750; }
.login-head__desc { display: block; margin-top: 15rpx; color: #746663; font-size: 24rpx; line-height: 1.7; }
.login-card { padding: 42rpx 30rpx 30rpx; text-align: center; }
.login-mark { display: flex; width: 112rpx; height: 112rpx; margin: 0 auto; align-items: center; justify-content: center; border-radius: 38rpx; background: #fff0e8; color: #c96f61; }
.login-card__title { display: block; margin-top: 24rpx; font-size: 30rpx; font-weight: 750; }
.login-card__desc { display: block; max-width: 500rpx; margin: 12rpx auto 0; color: #847672; font-size: 22rpx; line-height: 1.65; }
.avatar-picker { display: flex; width: 142rpx; height: 142rpx; margin: 30rpx auto 0; padding: 0; overflow: hidden; align-items: center; justify-content: center; border: 2rpx dashed #e6c8bd; border-radius: 44rpx; background: #fff8f3; color: #a86d61; }
.avatar-picker::after { border: 0; }
.avatar-picker__image { width: 100%; height: 100%; }
.avatar-picker__empty { display: flex; width: 100%; height: 100%; gap: 10rpx; flex-direction: column; align-items: center; justify-content: center; }
.avatar-picker__icon { display: flex; width: 58rpx; height: 58rpx; flex: none; align-items: center; justify-content: center; line-height: 1; }
.avatar-picker__label { display: block; height: 24rpx; flex: none; font-size: 19rpx; line-height: 24rpx; text-align: center; }
.nickname-field { display: flex; min-height: 92rpx; margin-top: 26rpx; padding: 0 24rpx; align-items: center; border: 2rpx solid #eee2dc; border-radius: 26rpx; background: #fff; text-align: left; }
.nickname-field__label { flex: 0 0 88rpx; color: #514541; font-size: 24rpx; font-weight: 700; }
.nickname-field__input { min-width: 0; height: 92rpx; flex: 1; color: #352d2b; font-size: 25rpx; }
.login-button { width: 100%; min-height: 92rpx; margin-top: 28rpx; border-radius: 27rpx; background: #d87263; color: #fff; font-size: 29rpx; font-weight: 700; box-shadow: 0 12rpx 24rpx rgba(185,91,78,.22); }
.login-button[disabled] { opacity: .65; }
.login-tip { display: block; margin-top: 16rpx; color: #948681; font-size: 20rpx; text-align: center; }
.agreements { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; margin-top: 24rpx; font-size: 24rpx; color: #746663; }
.consent-label { display: flex; min-height: 64rpx; align-items: center; }
.agreement-link { padding: 12rpx 0; color: #984d40; text-decoration: underline; }
.policy-overlay { position: fixed; z-index: 100; inset: 0; display: flex; align-items: center; justify-content: center; padding: 32rpx; background: rgba(47, 35, 31, .48); }
.policy-dialog { width: 100%; max-width: 680rpx; overflow: hidden; border-radius: 32rpx; background: #fffaf7; }
.policy-header { padding: 30rpx; border-bottom: 1rpx solid #eedfd8; text-align: center; font-size: 34rpx; font-weight: 700; }
.policy-body { height: 52vh; }
.policy-copy { padding: 0 30rpx 26rpx; color: #594c46; font-size: 28rpx; line-height: 1.75; }
.policy-heading { display: block; margin: 24rpx 0 6rpx; color: #42352f; font-weight: 700; }
.policy-actions { display: flex; gap: 18rpx; padding: 16rpx 26rpx 22rpx; }
.policy-action { flex: 1; padding: 18rpx; border-radius: 20rpx; background: #f4e4dc; color: #753f34; font-size: 28rpx; text-align: center; }
.policy-action--agree { background: #a45143; color: #fff; }
.policy-action--pressed { opacity: .8; }
</style>
