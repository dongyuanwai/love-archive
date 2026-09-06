import { onShareAppMessage, onShareTimeline, onShow } from '@dcloudio/uni-app'

const shareTitle = '爱恋存档｜愿每一种心情，都被温柔看见'
const sharePath = '/pages/index/index'
const shareImageUrl = '/static/icons/anniversary-kinds/relationship-active.png'

export const useAppShare = () => {
  onShow(() => {
    // #ifdef MP-WEIXIN
    uni.showShareMenu({
      menus: ['shareAppMessage', 'shareTimeline'],
    })
    // #endif
  })

  onShareAppMessage(() => ({
    title: shareTitle,
    path: sharePath,
    imageUrl: shareImageUrl,
  }))

  onShareTimeline(() => ({
    title: shareTitle,
    query: '',
    imageUrl: shareImageUrl,
  }))
}
