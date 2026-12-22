<script setup lang="ts">
import { onLaunch, onPageNotFound, onShow } from '@dcloudio/uni-app'
import { installAuthNavigationGuard } from '@/utils/auth-navigation'
import { refreshMoodEntries } from '@/utils/mood-entries'
import { syncTabBarSelection } from '@/utils/tab-bar'

declare const wx: Pick<typeof uni, 'getAccountInfoSync'>

const homePath = '/pages/index/index'

onLaunch(() => {
  installAuthNavigationGuard()
  console.info('爱恋存档已启动')
})

onShow(() => {
  let isRelease = false
  // #ifdef MP-WEIXIN
  const envVersion = wx.getAccountInfoSync?.().miniProgram?.envVersion ?? 'unknown'
  console.log('envVersion:', envVersion)
  isRelease = envVersion === 'release'
  // #endif
  void refreshMoodEntries(isRelease).then(syncTabBarSelection)
})

onPageNotFound(() => {
  uni.reLaunch({ url: homePath })
})
</script>

<style lang="scss">
@use './styles/global.scss';
</style>
