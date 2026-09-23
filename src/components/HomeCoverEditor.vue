<script setup lang="ts">
import { computed, getCurrentInstance, onMounted, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import type { HomeCover } from '@/utils/home-appearance'

const props = defineProps<{ initialCover: HomeCover }>()
const emit = defineEmits<{
  close: []
  save: [cover: HomeCover]
}>()

const previewWidth = Math.max(1, uni.upx2px(480))
const windowInfo = uni.getWindowInfo()
const safeAreaBottom = Math.max(0, windowInfo.windowHeight - (windowInfo.safeArea?.bottom || windowInfo.windowHeight))
const homeCoverHeight = Math.max(1, windowInfo.windowHeight - uni.upx2px(452) - safeAreaBottom)
const homeCoverRatio = homeCoverHeight / Math.max(1, windowInfo.windowWidth)
const previewHeight = Math.max(1, Math.round(previewWidth * homeCoverRatio))
const previewStyle = { height: `${previewHeight}px` }
const instance = getCurrentInstance()
const imagePath = ref(props.initialCover.mode === 'custom' ? props.initialCover.sourcePath || props.initialCover.imagePath : '')
const initialPositionX = ref(0)
const initialPositionY = ref(0)
const initialImageScale = ref(1)
const imageBaseWidth = ref(previewWidth)
const imageBaseHeight = ref(previewHeight)
const imageReady = ref(false)
const movableStyle = computed(() => ({
  width: `${imageBaseWidth.value}px`,
  height: `${imageBaseHeight.value}px`,
}))
const editorKey = ref(0)
const selectedNewImage = ref(false)
const saving = ref(false)
let currentPositionX = initialPositionX.value
let currentPositionY = initialPositionY.value
let currentImageScale = initialImageScale.value

const prepareImage = async (path: string, restorePosition: boolean) => {
  const info = await uni.getImageInfo({ src: path })
  if (!info.width || !info.height) throw new Error('图片尺寸读取失败')

  // 图片仅做等比“覆盖”计算。横图会比裁剪框更宽、竖图会更高，超出部分交给用户拖动选择。
  const coverScale = Math.max(previewWidth / info.width, previewHeight / info.height)
  const baseWidth = info.width * coverScale
  const baseHeight = info.height * coverScale
  const savedScale = restorePosition ? props.initialCover.scale : 1
  const positionX = restorePosition
    ? props.initialCover.offsetX * previewWidth
    : (previewWidth - baseWidth) / 2
  const positionY = restorePosition
    ? props.initialCover.offsetY * previewHeight
    : (previewHeight - baseHeight) / 2

  imagePath.value = path
  imageBaseWidth.value = baseWidth
  imageBaseHeight.value = baseHeight
  initialPositionX.value = positionX
  initialPositionY.value = positionY
  initialImageScale.value = savedScale
  currentPositionX = positionX
  currentPositionY = positionY
  currentImageScale = savedScale
  imageReady.value = true
  editorKey.value += 1
}

onMounted(() => {
  if (!imagePath.value) return
  imageReady.value = false
  const canRestorePosition = props.initialCover.mode === 'custom' && props.initialCover.cropVersion === 2
  void prepareImage(imagePath.value, canRestorePosition).catch(() => {
    imageReady.value = false
    uni.showToast({ title: '封面图片读取失败，请重新选择', icon: 'none' })
  })
})

interface MovableEvent {
  detail: {
    x?: number
    y?: number
    scale?: number
  }
}

const handleMove = (event: MovableEvent) => {
  // 手势过程只记录最终值，不反向写回 movable-view，避免逻辑层通信造成拖动延迟。
  if (typeof event.detail.x === 'number') currentPositionX = event.detail.x
  if (typeof event.detail.y === 'number') currentPositionY = event.detail.y
}
const handleScale = (event: MovableEvent) => {
  if (typeof event.detail.scale === 'number') currentImageScale = event.detail.scale
  if (typeof event.detail.x === 'number') currentPositionX = event.detail.x
  if (typeof event.detail.y === 'number') currentPositionY = event.detail.y
}

const chooseImage = async () => {
  if (saving.value) return
  // #ifndef MP-WEIXIN
  uni.showToast({ title: '请在微信小程序中选择封面图片', icon: 'none' })
  return
  // #endif
  // #ifdef MP-WEIXIN
  try {
    const result = await uni.chooseImage({ count: 1, sizeType: ['original'], sourceType: ['album', 'camera'] })
    const path = result.tempFilePaths[0] || ''
    if (!path) return
    await prepareImage(path, false)
    selectedNewImage.value = true
  } catch (error) {
    if (!/cancel/i.test((error as { errMsg?: string }).errMsg || '')) {
      uni.showToast({ title: '图片选择失败，请重试', icon: 'none' })
    }
  }
  // #endif
}

interface CropCanvasImage {
  src: string
  width: number
  height: number
  onload: (() => void) | null
  onerror: (() => void) | null
}

interface CropCanvasNode {
  width: number
  height: number
  getContext: (type: '2d') => CanvasRenderingContext2D
  createImage: () => CropCanvasImage
  requestAnimationFrame?: (callback: () => void) => number
}

const renderCroppedCover = () => new Promise<string>((resolve, reject) => {
  // #ifdef MP-WEIXIN
  // 首页会铺满屏幕，按约 3 倍逻辑宽度导出，避免在高像素密度手机上被二次放大后发虚。
  const outputWidth = Math.max(1080, Math.min(1440, Math.round(windowInfo.windowWidth * 3)))
  const outputHeight = Math.max(1, Math.round(outputWidth * homeCoverRatio))
  const query = uni.createSelectorQuery()
  if (instance?.proxy) query.in(instance.proxy)
  query.select('#homeCoverCanvas').fields({ node: true, size: true }, (result) => {
    const info = (Array.isArray(result) ? result[0] : result) as unknown as { node?: CropCanvasNode }
    const canvas = info?.node
    if (!canvas) {
      reject(new Error('封面画布创建失败'))
      return
    }
    canvas.width = outputWidth
    canvas.height = outputHeight
    const context = canvas.getContext('2d')
    const image = canvas.createImage()
    image.onload = () => {
      const scale = Math.min(3, Math.max(1, currentImageScale))
      const displayedWidth = imageBaseWidth.value * scale
      const displayedHeight = imageBaseHeight.value * scale
      const sourceWidth = Math.min(image.width, (previewWidth / displayedWidth) * image.width)
      const sourceHeight = Math.min(image.height, (previewHeight / displayedHeight) * image.height)
      const maxSourceX = Math.max(0, image.width - sourceWidth)
      const maxSourceY = Math.max(0, image.height - sourceHeight)
      const sourceX = Math.min(maxSourceX, Math.max(0, (-currentPositionX / displayedWidth) * image.width))
      const sourceY = Math.min(maxSourceY, Math.max(0, (-currentPositionY / displayedHeight) * image.height))

      context.clearRect(0, 0, outputWidth, outputHeight)
      context.drawImage(
        image as unknown as CanvasImageSource,
        sourceX,
        sourceY,
        sourceWidth,
        sourceHeight,
        0,
        0,
        outputWidth,
        outputHeight,
      )
      const exportImage = () => uni.canvasToTempFilePath({
        canvasId: 'homeCoverCanvas',
        canvas,
        width: outputWidth,
        height: outputHeight,
        destWidth: outputWidth,
        destHeight: outputHeight,
        fileType: 'jpg',
        // 导出的封面用于上传，适当压缩可稳定控制在后端 3MB 限制内。
        quality: .88,
        success: ({ tempFilePath }) => resolve(tempFilePath),
        fail: reject,
      })
      if (canvas.requestAnimationFrame) canvas.requestAnimationFrame(exportImage)
      else setTimeout(exportImage, 16)
    }
    image.onerror = () => reject(new Error('封面图片读取失败'))
    image.src = imagePath.value
  })
  query.exec()
  // #endif

  // #ifndef MP-WEIXIN
  reject(new Error('当前平台暂不支持生成封面'))
  // #endif
})

const save = async () => {
  if (!imagePath.value || saving.value) {
    if (!imagePath.value) void chooseImage()
    return
  }
  saving.value = true
  try {
    // #ifdef MP-WEIXIN
    uni.showLoading({ title: '正在生成封面', mask: true })
    const croppedPath = await renderCroppedCover()
    const croppedResult = await uni.saveFile({ tempFilePath: croppedPath })
    const sourcePath = selectedNewImage.value
      ? (await uni.saveFile({ tempFilePath: imagePath.value })).savedFilePath
      : imagePath.value
    emit('save', {
      mode: 'custom',
      imagePath: croppedResult.savedFilePath,
      sourcePath,
      offsetX: currentPositionX / previewWidth,
      offsetY: currentPositionY / previewHeight,
      scale: currentImageScale,
      isCropped: true,
      cropVersion: 2,
      sharedWithPartner: props.initialCover.sharedWithPartner,
    })
    // #endif
  } catch {
    uni.showToast({ title: '封面保存失败，请检查本机空间', icon: 'none' })
  } finally {
    uni.hideLoading()
    saving.value = false
  }
}
</script>

<template>
  <view class="cover-editor-mask" @touchmove.stop.prevent>
    <view class="cover-editor">
      <view class="cover-editor__header">
        <view class="cover-editor__header-action" role="button" hover-class="cover-editor__pressed" @tap="emit('close')">取消</view>
        <view class="cover-editor__heading"><text class="cover-editor__title">调整封面</text><text class="cover-editor__subtitle">拖动图片，双指缩放</text></view>
        <view class="cover-editor__header-action cover-editor__header-action--save" role="button" hover-class="cover-editor__pressed" @tap="save">保存</view>
      </view>

      <view class="cover-editor__stage" :style="previewStyle">
        <movable-area v-if="imagePath && imageReady" class="cover-editor__preview" :style="previewStyle" scale-area>
          <movable-view
            :key="editorKey"
            class="cover-editor__movable"
            direction="all"
            :x="initialPositionX"
            :y="initialPositionY"
            :scale="true"
            :scale-min="1"
            :scale-max="3"
            :scale-value="initialImageScale"
            :animation="false"
            :out-of-bounds="false"
            :style="movableStyle"
            @change="handleMove"
            @scale="handleScale"
          >
            <image class="cover-editor__image" :src="imagePath" mode="scaleToFill" />
          </movable-view>
          <view class="cover-editor__guide" aria-hidden="true" />
        </movable-area>
        <view v-else-if="imagePath" class="cover-editor__empty" :style="previewStyle">
          <text class="cover-editor__empty-title">正在读取图片…</text>
        </view>
        <view v-else class="cover-editor__empty" :style="previewStyle" role="button" hover-class="cover-editor__pressed" @tap="chooseImage">
          <view class="cover-editor__empty-icon"><AppIcon name="plus" :size="30" /></view>
          <text class="cover-editor__empty-title">选择一张喜欢的图片</text>
          <text class="cover-editor__empty-copy">可从相册选择或拍照</text>
        </view>
      </view>

      <view class="cover-editor__tips">
        <text>预览区域就是首页封面的显示范围</text>
        <view v-if="imagePath" class="cover-editor__replace" role="button" hover-class="cover-editor__pressed" @tap="chooseImage"><AppIcon name="edit" :size="16" /><text>重新选择</text></view>
      </view>
      <view class="cover-editor__save" role="button" hover-class="cover-editor__pressed" @tap="save">{{ imagePath ? '保存并使用' : '选择图片' }}</view>
      <canvas id="homeCoverCanvas" type="2d" class="cover-editor__canvas" />
    </view>
  </view>
</template>

<style scoped lang="scss">
.cover-editor-mask { position: fixed; inset: 0; z-index: 1100; display: flex; padding-bottom: calc(108rpx + env(safe-area-inset-bottom)); align-items: flex-end; justify-content: center; background: rgba(55, 39, 34, .48); box-sizing: border-box; }
.cover-editor { width: 100%; padding: 24rpx 32rpx 32rpx; border-radius: 36rpx 36rpx 0 0; background: #fffaf7; box-shadow: 0 -16rpx 50rpx rgba(84, 57, 45, .12); }
.cover-editor__header { display: flex; min-height: 76rpx; align-items: center; justify-content: space-between; }
.cover-editor__heading { text-align: center; }
.cover-editor__title, .cover-editor__subtitle { display: block; }
.cover-editor__title { color: #4f3c35; font-size: 30rpx; font-weight: 650; }
.cover-editor__subtitle { margin-top: 5rpx; color: #9b8277; font-size: 20rpx; }
.cover-editor__header-action { display: flex; min-width: 96rpx; min-height: 64rpx; align-items: center; justify-content: center; color: #8d7166; font-size: 25rpx; }
.cover-editor__header-action--save { color: #bd6656; font-weight: 600; }
.cover-editor__stage { display: flex; min-height: 720rpx; margin-top: 14rpx; align-items: center; justify-content: center; }
.cover-editor__preview { position: relative; width: 480rpx; height: 720rpx; overflow: hidden; border: 6rpx solid #fff; border-radius: 30rpx; background: #eadfd8; box-shadow: 0 12rpx 36rpx rgba(111, 76, 60, .13); }
.cover-editor__movable { transform-origin: center; }
.cover-editor__image { display: block; width: 100%; height: 100%; }
.cover-editor__guide { position: absolute; inset: 22rpx; z-index: 2; border: 1rpx solid rgba(255, 255, 255, .72); border-radius: 22rpx; pointer-events: none; }
.cover-editor__empty { display: flex; width: 480rpx; height: 720rpx; flex-direction: column; align-items: center; justify-content: center; border: 2rpx dashed #e5c7ba; border-radius: 30rpx; background: #fff4ee; color: #9a6559; }
.cover-editor__empty-icon { display: flex; width: 88rpx; height: 88rpx; align-items: center; justify-content: center; border-radius: 28rpx; background: #f8ddd2; }
.cover-editor__empty-title { margin-top: 28rpx; font-size: 28rpx; font-weight: 600; }
.cover-editor__empty-copy { margin-top: 10rpx; color: #aa8c80; font-size: 22rpx; }
.cover-editor__tips { display: flex; min-height: 72rpx; align-items: center; justify-content: space-between; color: #9b8277; font-size: 21rpx; }
.cover-editor__replace { display: flex; min-height: 64rpx; gap: 8rpx; padding: 0 8rpx 0 18rpx; align-items: center; color: #a56558; }
.cover-editor__save { display: flex; min-height: 88rpx; align-items: center; justify-content: center; border-radius: 28rpx; background: #cd7868; color: #fff; font-size: 28rpx; font-weight: 650; box-shadow: 0 10rpx 24rpx rgba(183, 91, 72, .18); }
.cover-editor__canvas { position: fixed; top: -1400px; left: -1000px; width: 400px; height: 600px; opacity: .01; pointer-events: none; }
.cover-editor__pressed { opacity: .65; }
</style>
