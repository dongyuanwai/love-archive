<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { onLoad, onShareAppMessage, onShow, onUnload } from '@dcloudio/uni-app'
import AppIcon from '@/components/AppIcon.vue'
import LoadingIndicator from '@/components/LoadingIndicator.vue'
import { deletePendingLittleThingImage, uploadLittleThingImage } from '@/api/little-things'
import { useArchiveStore } from '@/stores/archive'
import { littleThingCategories, littleThingIdeas, useLittleThingsStore, type LittleThing, type LittleThingCategory } from '@/stores/little-things'
import { todayString } from '@/utils/date'

const archive = useArchiveStore()
const things = useLittleThingsStore()
const tab = ref('pending')
const category = ref('全部')
const sheet = ref<'ideas' | 'edit' | 'complete' | 'detail' | ''>('')
const selectedId = ref('')
const selected = computed(() => things.items.find((item) => item.id === selectedId.value))
const form = reactive({
  title: '',
  category: '日常陪伴' as LittleThingCategory,
  plannedDate: '',
  note: '',
  visibleToPartner: false,
  completedDate: todayString(),
  memory: '',
  images: [] as string[],
  imageIds: [] as string[],
  ideaId: '',
})
const busy = ref(false)
const posterSharing = ref(false)
const shareItemId = ref('')
const temporarySavedPaths = new Set<string>()
let pageClosed = false
const visibleItems = computed(() => tab.value === 'pending' ? things.pending : things.completed)
const ideas = computed(() => littleThingIdeas.filter((idea) => category.value === '全部' || idea.category === category.value))
const toast = (title: string) => uni.showToast({ title, icon: 'none' })
const formatDate = (date: string) => date.replace(/-/g, '.')
const scopeLabel = (item: LittleThing) => item.visibility === 'private'
  ? '仅自己可见'
  : item.relationshipId === archive.activeRelationship?.id ? '对方可见' : '我保留的回忆'
const partnerVisibilityChecked = computed(() => Boolean(archive.activeRelationship && form.visibleToPartner))
const login = () => {
  if (archive.user.isLoggedIn && archive.user.id) return true
  uni.navigateTo({ url: '/pages/login/index?back=1' })
  return false
}
const removeLocalImage = (filePath: string) => {
  // #ifdef MP-WEIXIN
  uni.removeSavedFile({ filePath, fail: () => {} })
  // #endif
}
const discardPhotos = () => {
  temporarySavedPaths.forEach(removeLocalImage)
  temporarySavedPaths.clear()
}
const closeSheet = () => {
  if (busy.value) return
  discardPhotos()
  sheet.value = ''
}
onUnload(() => { pageClosed = true; discardPhotos() })
watch(() => archive.user.id, (next, previous) => {
  if (previous && next !== previous) { discardPhotos(); sheet.value = ''; selectedId.value = '' }
})

const openEditor = (item?: LittleThing, idea?: typeof littleThingIdeas[number]) => {
  discardPhotos()
  selectedId.value = item?.id || ''
  Object.assign(form, { title: item?.title || idea?.title || '', category: item?.category || idea?.category || '日常陪伴',
    plannedDate: item?.plannedDate || '', note: item?.note || '', ideaId: item?.ideaId || idea?.id || '',
    visibleToPartner: item ? item.visibility === 'partner' && item.relationshipId === archive.activeRelationship?.id : Boolean(archive.activeRelationship) })
  sheet.value = 'edit'
}
onLoad((query) => { if (query?.action === 'add') openEditor() })
onShow(() => { if (archive.user.isLoggedIn) void things.reload() })
const togglePartnerVisibility = (event: Event) => {
  if (!archive.activeRelationship) return
  form.visibleToPartner = (event as unknown as { detail: { value: boolean } }).detail.value
}
const saveThing = async () => {
  if (busy.value || !login()) return
  if (!form.title.trim()) return toast('给这件小事起个名字吧')
  busy.value = true
  try {
    const draft = { title: form.title.trim(), category: form.category, plannedDate: form.plannedDate, note: form.note.trim(),
      visibility: partnerVisibilityChecked.value ? 'partner' as const : 'private' as const }
    if (selectedId.value) await things.update(selectedId.value, draft)
    else await things.add({ ...draft, ideaId: form.ideaId || undefined })
    sheet.value = ''
    toast(selectedId.value ? '小事已更新' : '已加入想做的清单')
    if (!selectedId.value) tab.value = 'pending'
  } catch (error) { toast(error instanceof Error ? error.message : '保存失败') }
  finally { busy.value = false }
}
const openDetail = (item: LittleThing) => { selectedId.value = item.id; sheet.value = 'detail' }
const openCompletion = (item: LittleThing) => {
  discardPhotos()
  selectedId.value = item.id
  Object.assign(form, {
    completedDate: item.completedDate || todayString(),
    memory: item.memory,
    images: [...item.images],
    imageIds: [...item.imageIds],
  })
  sheet.value = 'complete'
}
const chooseImages = async () => {
  if (busy.value || form.images.length >= 3) return
  // #ifndef MP-WEIXIN
  toast('请在微信小程序中体验照片选择')
  return
  // #endif
  // #ifdef MP-WEIXIN
  busy.value = true
  const imageOwner = archive.user.id
  try {
    const result = await uni.chooseImage({ count: 3 - form.images.length, sizeType: ['compressed'], sourceType: ['album', 'camera'] })
    const files = result.tempFiles as { path: string; size: number }[]
    for (const file of files.slice(0, 3 - form.images.length)) {
      if (pageClosed || imageOwner !== archive.user.id) break
      if (file.size > 3 * 1024 * 1024) { toast('单张照片不能超过3MB'); continue }
      const saved = await uni.saveFile({ tempFilePath: file.path })
      if (pageClosed || imageOwner !== archive.user.id) { removeLocalImage(saved.savedFilePath); break }
      form.images.push(saved.savedFilePath)
      form.imageIds.push('')
      temporarySavedPaths.add(saved.savedFilePath)
    }
  } catch (error) {
    if (!/cancel/i.test((error as { errMsg?: string }).errMsg || '')) toast('照片未能保存，请检查本机空间后重试')
  } finally { busy.value = false }
  // #endif
}
const removeDraftImage = (index: number) => {
  if (busy.value) return
  const [path] = form.images.splice(index, 1)
  form.imageIds.splice(index, 1)
  if (!path) return
  if (temporarySavedPaths.delete(path)) removeLocalImage(path)
}
const preview = (urls: string[], current: string) => uni.previewImage({ urls, current })

interface ShareCanvasImage {
  src: string
  width: number
  height: number
  onload: (() => void) | null
  onerror: (() => void) | null
}

interface ShareCanvasNode {
  width: number
  height: number
  getContext: (type: '2d') => CanvasRenderingContext2D
  createImage: () => ShareCanvasImage
  requestAnimationFrame?: (callback: () => void) => number
}

const shareImageCache = new Map<string, string>()
const posterImageCache = new Map<string, string>()
const defaultShareImage = '/static/icons/little-things.png'
const miniProgramCodeImage = '/static/mini-program-code.png'
const sharePath = '/pages/little-things/index'
const shareTitle = (item: LittleThing) => item.completedDate
  ? `我们完成了「${item.title}」`
  : `一起去完成：${item.title}`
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
const loadShareImage = (canvas: ShareCanvasNode, src: string) => new Promise<ShareCanvasImage | null>((resolve) => {
  const image = canvas.createImage()
  image.onload = () => resolve(image)
  image.onerror = () => resolve(null)
  image.src = src
})
const drawCoverImage = (
  context: CanvasRenderingContext2D,
  image: ShareCanvasImage,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) => {
  const sourceRatio = image.width / image.height
  const targetRatio = width / height
  let sourceX = 0
  let sourceY = 0
  let sourceWidth = image.width
  let sourceHeight = image.height
  if (sourceRatio > targetRatio) {
    sourceWidth = image.height * targetRatio
    sourceX = (image.width - sourceWidth) / 2
  } else {
    sourceHeight = image.width / targetRatio
    sourceY = (image.height - sourceHeight) / 2
  }
  context.save()
  drawRoundedRect(context, x, y, width, height, radius)
  context.clip()
  context.drawImage(
    image as unknown as CanvasImageSource,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    x,
    y,
    width,
    height,
  )
  context.restore()
}
const fitShareText = (context: CanvasRenderingContext2D, text: string, maxWidth: number) => {
  if (context.measureText(text).width <= maxWidth) return text
  let value = text
  while (value && context.measureText(`${value}…`).width > maxWidth) value = value.slice(0, -1)
  return `${value}…`
}
const wrapCanvasText = (
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
) => {
  const characters = Array.from(text)
  const lines: string[] = []
  let current = ''
  for (let index = 0; index < characters.length; index += 1) {
    const candidate = `${current}${characters[index]}`
    if (current && context.measureText(candidate).width > maxWidth) {
      lines.push(current)
      current = characters[index] || ''
      if (lines.length === maxLines - 1) {
        current += characters.slice(index + 1).join('')
        break
      }
    } else current = candidate
  }
  if (current) lines.push(fitShareText(context, current, maxWidth))
  return lines.slice(0, maxLines)
}
const drawSharePhotos = (
  context: CanvasRenderingContext2D,
  images: ShareCanvasImage[],
  emptyText: string,
) => {
  const x = 30
  const y = 122
  const width = 440
  const height = 190
  const gap = 7
  if (!images.length) {
    const gradient = context.createLinearGradient(x, y, x + width, y + height)
    gradient.addColorStop(0, '#f9e2e1')
    gradient.addColorStop(1, '#fff0df')
    drawRoundedRect(context, x, y, width, height, 18)
    context.fillStyle = gradient
    context.fill()
    context.fillStyle = 'rgba(255, 255, 255, .72)'
    context.beginPath()
    context.arc(250, 214, 48, 0, Math.PI * 2)
    context.fill()
    context.fillStyle = '#cf7d6d'
    context.font = '700 48px sans-serif'
    context.textAlign = 'center'
    context.fillText('♡', 250, 231)
    context.fillStyle = '#9d746c'
    context.font = '500 14px sans-serif'
    context.fillText(emptyText, 250, 282)
    context.textAlign = 'left'
    return
  }
  if (images.length === 1) {
    drawCoverImage(context, images[0]!, x, y, width, height, 18)
    return
  }
  if (images.length === 2) {
    const cellWidth = (width - gap) / 2
    drawCoverImage(context, images[0]!, x, y, cellWidth, height, 18)
    drawCoverImage(context, images[1]!, x + cellWidth + gap, y, cellWidth, height, 18)
    return
  }
  const leftWidth = 276
  const rightWidth = width - leftWidth - gap
  const rightHeight = (height - gap) / 2
  drawCoverImage(context, images[0]!, x, y, leftWidth, height, 18)
  drawCoverImage(context, images[1]!, x + leftWidth + gap, y, rightWidth, rightHeight, 18)
  drawCoverImage(context, images[2]!, x + leftWidth + gap, y + rightHeight + gap, rightWidth, rightHeight, 18)
}
const renderShareImage = (item: LittleThing) => new Promise<string>((resolve, reject) => {
  const cacheKey = ['share-v3', item.id, item.title, item.plannedDate, item.completedDate, ...item.images].join('|')
  const cachedPath = shareImageCache.get(cacheKey)
  if (cachedPath) {
    resolve(cachedPath)
    return
  }

  // #ifdef MP-WEIXIN
  const width = 500
  const height = 400
  const query = uni.createSelectorQuery()
  query.select('#littleThingShareCanvas').fields({ node: true, size: true }, (result) => {
    const info = (Array.isArray(result) ? result[0] : result) as unknown as { node?: ShareCanvasNode }
    const canvas = info?.node
    if (!canvas) {
      reject(new Error('分享图片生成失败'))
      return
    }
    const pixelRatio = Math.min(uni.getWindowInfo().pixelRatio || 1, 3)
    canvas.width = width * pixelRatio
    canvas.height = height * pixelRatio
    const context = canvas.getContext('2d')
    context.scale(pixelRatio, pixelRatio)

    const background = context.createLinearGradient(0, 0, width, height)
    background.addColorStop(0, '#fff9f7')
    background.addColorStop(1, '#fcebea')
    context.fillStyle = background
    context.fillRect(0, 0, width, height)

    const exportImage = () => {
      uni.canvasToTempFilePath({
        canvasId: 'littleThingShareCanvas',
        canvas,
        // 导出完整画布，避免 CSS 尺寸与高清像素尺寸换算时裁掉内容。
        destWidth: width * 2,
        destHeight: height * 2,
        fileType: 'png',
        success: ({ tempFilePath }) => {
          shareImageCache.set(cacheKey, tempFilePath)
          resolve(tempFilePath)
        },
        fail: reject,
      })
    }

    if (!item.completedDate) {
      context.fillStyle = 'rgba(232, 160, 151, .16)'
      context.beginPath()
      context.arc(466, 30, 88, 0, Math.PI * 2)
      context.fill()
      context.beginPath()
      context.arc(38, 380, 72, 0, Math.PI * 2)
      context.fill()

      drawRoundedRect(context, 135, 26, 230, 38, 19)
      context.fillStyle = 'rgba(255, 255, 255, .82)'
      context.fill()
      context.fillStyle = '#a9665c'
      context.font = '600 16px sans-serif'
      context.textAlign = 'center'
      context.fillText('情侣必做的 100 件小事', 250, 51)

      context.fillStyle = '#89675f'
      context.font = '500 17px sans-serif'
      context.textAlign = 'center'
      context.fillText('想邀请你，和我一起', 250, 108)
      context.fillStyle = '#4e403d'
      context.font = '700 34px sans-serif'
      const titleLines = wrapCanvasText(context, item.title, 396, 2)
      const titleStartY = titleLines.length === 1 ? 174 : 153
      titleLines.forEach((line, index) => context.fillText(line, 250, titleStartY + index * 43))

      drawRoundedRect(context, 50, 236, 400, 92, 23)
      context.fillStyle = 'rgba(255, 255, 255, .86)'
      context.fill()
      context.fillStyle = '#f6ddd7'
      context.beginPath()
      context.arc(98, 282, 28, 0, Math.PI * 2)
      context.fill()
      context.fillStyle = '#c57668'
      context.font = '700 31px sans-serif'
      context.fillText('♡', 98, 293)
      context.fillStyle = '#89675f'
      context.font = '500 15px sans-serif'
      context.textAlign = 'left'
      context.fillText(item.plannedDate ? `计划在 ${formatDate(item.plannedDate)}` : '时间不设限，期待先收好', 140, 273)
      context.fillStyle = '#8b5e56'
      context.font = '700 21px sans-serif'
      context.fillText('把这件小事加入我们的清单', 140, 304, 286)

      context.fillStyle = '#89675f'
      context.font = '400 15px sans-serif'
      context.textAlign = 'center'
      context.fillText('爱恋存档 · 把期待慢慢变成回忆', 250, 369)
      if (canvas.requestAnimationFrame) canvas.requestAnimationFrame(exportImage)
      else setTimeout(exportImage, 16)
      return
    }

    context.fillStyle = '#a8665b'
    context.font = '600 12px sans-serif'
    context.fillText('LOVE ARCHIVE · OUR LITTLE THINGS', 30, 28)
    context.fillStyle = '#4f403d'
    context.font = '700 19px sans-serif'
    context.fillText('情侣之间必做的 100 件小事', 30, 58)
    context.fillStyle = '#bf7062'
    context.font = '700 27px sans-serif'
    context.fillText(fitShareText(context, `之「${item.title}」`, 440), 30, 98)

    void Promise.all(item.images.slice(0, 3).map((src) => loadShareImage(canvas, src))).then((loaded) => {
      drawSharePhotos(
        context,
        loaded.filter((image): image is ShareCanvasImage => Boolean(image)),
        '把期待完成，也把这一刻收藏',
      )
      context.fillStyle = '#7d6862'
      context.font = '600 15px sans-serif'
      context.fillText(`我们在 ${formatDate(item.completedDate)} 完成啦`, 30, 344)
      context.fillStyle = '#a58f89'
      context.font = '400 12px sans-serif'
      context.textAlign = 'right'
      context.fillText('来自「爱恋存档」', 470, 344)
      context.textAlign = 'center'
      context.fillText('把想一起做的事，慢慢变成两个人的回忆', width / 2, 378)

      if (canvas.requestAnimationFrame) canvas.requestAnimationFrame(exportImage)
      else setTimeout(exportImage, 16)
    }).catch(reject)
  })
  query.exec()
  // #endif

  // #ifndef MP-WEIXIN
  reject(new Error('当前平台不支持生成微信分享图'))
  // #endif
})
const drawPosterPhotos = (
  context: CanvasRenderingContext2D,
  images: ShareCanvasImage[],
) => {
  const x = 42
  const y = 184
  const width = 516
  const height = 360
  const gap = 9
  if (!images.length) {
    const gradient = context.createLinearGradient(x, y, x + width, y + height)
    gradient.addColorStop(0, '#f9dfe0')
    gradient.addColorStop(1, '#fff0df')
    drawRoundedRect(context, x, y, width, height, 24)
    context.fillStyle = gradient
    context.fill()
    context.fillStyle = 'rgba(255, 255, 255, .75)'
    context.beginPath()
    context.arc(300, 348, 66, 0, Math.PI * 2)
    context.fill()
    context.fillStyle = '#cf7d6d'
    context.font = '700 64px sans-serif'
    context.textAlign = 'center'
    context.fillText('♡', 300, 371)
    context.fillStyle = '#956f67'
    context.font = '500 17px sans-serif'
    context.fillText('把期待完成，也把这一刻收藏', 300, 498)
    context.textAlign = 'left'
    return
  }
  if (images.length === 1) {
    drawCoverImage(context, images[0]!, x, y, width, height, 24)
    return
  }
  if (images.length === 2) {
    const cellWidth = (width - gap) / 2
    drawCoverImage(context, images[0]!, x, y, cellWidth, height, 24)
    drawCoverImage(context, images[1]!, x + cellWidth + gap, y, cellWidth, height, 24)
    return
  }
  const leftWidth = 322
  const rightWidth = width - leftWidth - gap
  const rightHeight = (height - gap) / 2
  drawCoverImage(context, images[0]!, x, y, leftWidth, height, 24)
  drawCoverImage(context, images[1]!, x + leftWidth + gap, y, rightWidth, rightHeight, 24)
  drawCoverImage(context, images[2]!, x + leftWidth + gap, y + rightHeight + gap, rightWidth, rightHeight, 24)
}
const renderPosterImage = (item: LittleThing) => new Promise<string>((resolve, reject) => {
  const cacheKey = ['poster-v2', item.id, item.title, item.completedDate, item.note, item.memory, ...item.images].join('|')
  const cachedPath = posterImageCache.get(cacheKey)
  if (cachedPath) {
    resolve(cachedPath)
    return
  }

  // #ifdef MP-WEIXIN
  const width = 600
  const query = uni.createSelectorQuery()
  query.select('#littleThingPosterCanvas').fields({ node: true, size: true }, (result) => {
    const info = (Array.isArray(result) ? result[0] : result) as unknown as { node?: ShareCanvasNode }
    const canvas = info?.node
    if (!canvas) {
      reject(new Error('海报生成失败'))
      return
    }
    const context = canvas.getContext('2d')
    context.font = '400 19px sans-serif'
    const copy = [item.note.trim(), item.memory.trim()]
      .filter((text, index, values) => text && values.indexOf(text) === index)
      .join('\n\n')
    const copyLines = copy ? copy.split('\n').flatMap((paragraph) => paragraph
      ? wrapCanvasText(context, paragraph, 500, 100)
      : ['']) : []
    const footerY = Math.max(730, 632 + copyLines.length * 29 + 36)
    const height = footerY + 250
    const pixelRatio = Math.min(uni.getWindowInfo().pixelRatio || 1, 3)
    canvas.width = width * pixelRatio
    canvas.height = height * pixelRatio
    context.scale(pixelRatio, pixelRatio)

    const background = context.createLinearGradient(0, 0, width, height)
    background.addColorStop(0, '#fffaf8')
    background.addColorStop(.56, '#fdf2ef')
    background.addColorStop(1, '#f8e3e2')
    context.fillStyle = background
    context.fillRect(0, 0, width, height)
    context.fillStyle = 'rgba(238, 182, 172, .22)'
    context.beginPath()
    context.arc(558, 40, 104, 0, Math.PI * 2)
    context.fill()
    context.fillStyle = '#a7655a'
    context.font = '600 14px sans-serif'
    context.fillText('LOVE ARCHIVE · OUR LITTLE THINGS', 42, 34)
    context.fillStyle = '#4e403d'
    context.font = '700 23px sans-serif'
    context.fillText('情侣之间必做的 100 件小事', 42, 73)
    context.fillStyle = '#bc6f61'
    context.font = '700 34px sans-serif'
    wrapCanvasText(context, `之「${item.title}」`, 516, 2).forEach((line, index) => {
      context.fillText(line, 42, 116 + index * 42)
    })

    void Promise.all([
      Promise.all(item.images.slice(0, 3).map((src) => loadShareImage(canvas, src))),
      loadShareImage(canvas, miniProgramCodeImage),
    ]).then(([loadedPhotos, miniProgramCode]) => {
      if (!miniProgramCode) {
        reject(new Error('小程序码加载失败'))
        return
      }
      drawPosterPhotos(context, loadedPhotos.filter((image): image is ShareCanvasImage => Boolean(image)))
      context.fillStyle = '#806963'
      context.font = '600 17px sans-serif'
      context.fillText(`我们在 ${formatDate(item.completedDate)} 完成啦`, 42, 584)

      if (copyLines.length) {
        context.fillStyle = '#78615b'
        context.font = '400 19px sans-serif'
        copyLines.forEach((line, index) => context.fillText(line, 50, 632 + index * 29))
      } else {
        context.fillStyle = '#987b73'
        context.font = '400 20px sans-serif'
        context.fillText('又一件想做的小事，变成了我们的回忆。', 42, 650)
      }

      drawRoundedRect(context, 32, footerY, 536, 190, 24)
      context.fillStyle = 'rgba(255, 255, 255, .9)'
      context.fill()
      context.drawImage(miniProgramCode as unknown as CanvasImageSource, 50, footerY + 18, 154, 154)
      context.fillStyle = '#9f665b'
      context.font = '600 14px sans-serif'
      context.fillText('微信扫码打开', 228, footerY + 36)
      context.fillStyle = '#4f403d'
      context.font = '700 29px sans-serif'
      context.fillText('爱恋存档', 228, footerY + 78)
      context.fillStyle = '#88736e'
      context.font = '400 15px sans-serif'
      context.fillText('记录心情、珍藏重要日子，', 228, footerY + 116)
      context.fillText('把共同的小事慢慢变成回忆。', 228, footerY + 143)
      context.fillStyle = '#aa827a'
      context.font = '500 13px sans-serif'
      context.textAlign = 'center'
      context.fillText('愿每一种心情，都被温柔看见', width / 2, height - 22)

      const exportImage = () => {
        uni.canvasToTempFilePath({
          canvasId: 'littleThingPosterCanvas',
          canvas,
          destWidth: 1200,
          destHeight: height * 2,
          fileType: 'png',
          success: ({ tempFilePath }) => {
            posterImageCache.set(cacheKey, tempFilePath)
            resolve(tempFilePath)
          },
          fail: reject,
        })
      }
      if (canvas.requestAnimationFrame) canvas.requestAnimationFrame(exportImage)
      else setTimeout(exportImage, 16)
    }).catch(reject)
  })
  query.exec()
  // #endif

  // #ifndef MP-WEIXIN
  reject(new Error('当前平台不支持生成朋友圈海报'))
  // #endif
})
const prepareShare = (item: LittleThing) => { shareItemId.value = item.id }
declare const wx: {
  showShareImageMenu?: (options: {
    path: string
    success: () => void
    fail: (error: { errMsg?: string }) => void
  }) => void
}

const sharePoster = async (item: LittleThing) => {
  if (posterSharing.value || !item.completedDate) return
  // #ifndef MP-WEIXIN
  toast('请在微信小程序中分享')
  return
  // #endif
  // #ifdef MP-WEIXIN
  if (typeof wx === 'undefined' || !wx.showShareImageMenu) {
    uni.showModal({ title: '请更新微信', content: '当前微信版本暂不支持图片分享菜单，请更新微信后再试。', showCancel: false })
    return
  }
  posterSharing.value = true
  uni.showLoading({ title: '正在生成海报…', mask: true })
  try {
    const path = await renderPosterImage(item)
    uni.hideLoading()
    await new Promise<void>((resolve, reject) => {
      wx.showShareImageMenu!({ path, success: resolve, fail: reject })
    })
  } catch (error) {
    uni.hideLoading()
    const message = (error as { errMsg?: string; message?: string }).errMsg || (error as Error).message || ''
    if (!/cancel/i.test(message)) toast('暂时无法分享，请稍后重试')
  } finally {
    posterSharing.value = false
  }
  // #endif
}

onShareAppMessage((options) => {
  const datasetId = (options as unknown as { target?: { dataset?: { id?: string } } }).target?.dataset?.id
  const item = things.items.find((entry) => entry.id === (datasetId || shareItemId.value))
  if (!item) {
    return {
      title: '爱恋存档｜把想一起做的事，慢慢变成回忆',
      path: sharePath,
      imageUrl: defaultShareImage,
    }
  }
  const fallback = {
    title: shareTitle(item),
    path: sharePath,
    imageUrl: item.completedDate ? (item.images[0] || defaultShareImage) : defaultShareImage,
  }
  return {
    ...fallback,
    promise: renderShareImage(item)
      .then((imageUrl) => ({ ...fallback, imageUrl }))
      .catch(() => fallback),
  }
})

const saveCompletion = async () => {
  if (busy.value || !login() || !selected.value) return
  if (!form.completedDate || form.completedDate > todayString()) return toast('完成日期不能晚于今天')
  const pendingImageIds: string[] = []
  busy.value = true
  try {
    const imageIds: string[] = []
    for (const [index, path] of form.images.entries()) {
      const existingId = form.imageIds[index]
      if (existingId) imageIds.push(existingId)
      else {
        const uploaded = await uploadLittleThingImage(path)
        pendingImageIds.push(uploaded.id)
        imageIds.push(uploaded.id)
      }
    }
    await things.complete(selectedId.value, {
      completedDate: form.completedDate,
      memory: form.memory.trim(),
      imageIds,
    })
    discardPhotos()
    sheet.value = 'detail'
    tab.value = 'done'
    toast('又收藏了一件小事')
  } catch (error) {
    await Promise.allSettled(pendingImageIds.map(deletePendingLittleThingImage))
    toast(error instanceof Error ? error.message : '保存失败')
  } finally { busy.value = false }
}
const undo = (item: LittleThing) => uni.showModal({
  title: '放回想做的清单？', content: '会撤销完成日期，保留你写下的感受和照片。', confirmColor: '#bd7467',
  success: async ({ confirm }) => {
    if (!confirm || busy.value) return
    busy.value = true
    try { await things.undo(item.id); sheet.value = ''; tab.value = 'pending' }
    catch (error) { toast(error instanceof Error ? error.message : '操作失败') }
    finally { busy.value = false }
  },
})
const remove = (item: LittleThing) => uni.showModal({
  title: '移除这件小事？', content: '这件小事和附带的感受、照片将永久删除，无法恢复。', confirmColor: '#bd7467',
  success: async ({ confirm }) => {
    if (!confirm || busy.value) return
    busy.value = true
    try { await things.remove(item.id); sheet.value = '' }
    catch (error) { toast(error instanceof Error ? error.message : '移除失败') }
    finally { busy.value = false }
  },
})
const joinRelationship = async (item: LittleThing) => {
  if (!archive.activeRelationship || (item.relationshipId === archive.activeRelationship.id && item.visibility === 'partner')) return
  if (busy.value) return
  busy.value = true
  try {
    await things.update(item.id, {
      title: item.title,
      category: item.category,
      plannedDate: item.plannedDate,
      note: item.note,
      visibility: 'partner',
    })
    toast('对方现在可以看到这件小事了')
  } catch (error) { toast(error instanceof Error ? error.message : '保存失败') }
  finally { busy.value = false }
}
const writeMood = (item: LittleThing) => {
  const content = `一起完成了「${item.title}」。${item.memory ? `\n${item.memory}` : ''}`
  things.moodDraft = { content: content.slice(0, 1000), date: item.completedDate }
  uni.navigateTo({ url: '/pages/create/index?fromLittleThing=1', fail: () => { things.moodDraft = null; toast('页面暂时无法打开') } })
}
</script>

<template>
  <view class="page-shell little-things-page">
    <view class="intro">
      <text class="eyebrow">OUR LITTLE WISHES</text>
      <text class="intro__title">一起做的小事</text>
      <text class="muted">不着急，一件一件，慢慢和你完成。</text>
    </view>
    <view class="journey card">
      <view class="journey__heart"><AppIcon name="little-things" :size="34" /></view>
      <view class="journey__copy"><text class="journey__label">把期待，变成回忆</text><view class="journey__number"><text>{{ things.completed.length }}</text><text>件小事已完成</text></view></view>
      <view class="journey__pending"><text>{{ things.pending.length }}</text><text>件期待</text></view>
    </view>
    <view class="actions">
      <view class="action action--primary" role="button" hover-class="pressed" @tap="sheet = 'ideas'"><AppIcon name="little-things" :size="24" /><text>100 件灵感</text></view>
      <view class="action" role="button" hover-class="pressed" @tap="openEditor()"><AppIcon name="plus" :size="18" /><text>自己添加</text></view>
    </view>
    <view class="tabs">
      <view class="tab" :class="{ 'tab--active': tab === 'pending' }" role="button" @tap="tab = 'pending'">想做的 {{ things.pending.length }}</view>
      <view class="tab" :class="{ 'tab--active': tab === 'done' }" role="button" @tap="tab = 'done'">已完成 {{ things.completed.length }}</view>
    </view>
    <view v-if="things.loading && !things.loaded" class="empty card"><LoadingIndicator text="正在整理小事清单…" compact /></view>
    <view v-else-if="things.error && !things.loaded" class="empty card"><text>{{ things.error }}</text><view class="action" @tap="things.reload()">重新读取</view></view>
    <view v-else-if="!visibleItems.length" class="empty card">
      <view class="empty__icon"><AppIcon :name="tab === 'done' ? 'check' : 'little-things'" :size="34" /></view>
      <text class="empty__title">{{ tab === 'done' ? '美好会一件件发生' : '第一件，想和 TA 做什么？' }}</text>
      <text class="muted">{{ tab === 'done' ? '完成一件小事，把那一天留在这里。' : '一顿晚餐，一次散步，都值得期待。' }}</text>
      <view class="text-action" role="button" @tap="sheet = 'ideas'">去灵感里看看 <AppIcon name="chevron" :size="13" /></view>
    </view>
    <view v-for="item in visibleItems" :key="item.id" class="thing card" hover-class="pressed" @tap="openDetail(item)">
      <view class="thing__top"><text class="tag">{{ item.category }}</text><text class="scope">{{ scopeLabel(item) }}</text></view>
      <text class="thing__title">{{ item.title }}</text>
      <text v-if="item.completedDate" class="thing__date">{{ formatDate(item.completedDate) }} · 已一起完成</text>
      <text v-else class="thing__date">{{ item.plannedDate ? `${formatDate(item.plannedDate)} · 计划去做` : '时间还没定，期待先收好' }}</text>
      <text v-if="item.completedDate && item.memory" class="thing__memory">{{ item.memory }}</text>
      <view v-if="item.completedDate && item.images.length" class="photos"><image v-for="image in item.images" :key="image" :src="image" mode="aspectFill" @tap.stop="preview(item.images, image)" /></view>
      <view class="thing__footer">
        <view v-if="!item.completedDate && item.canComplete" class="complete-action" role="button" @tap.stop="openCompletion(item)"><AppIcon name="check" :size="16" /><text>标记完成</text></view>
        <text v-else-if="item.completedDate" class="scope">由{{ item.authorRole === 'me' ? '我' : item.creatorName }}留下的回忆</text>
        <view v-if="!item.completedDate" class="thing__footer-actions">
          <text class="scope">由{{ item.authorRole === 'me' ? '我' : item.creatorName }}加入清单</text>
          <button class="thing-share-action" open-type="share" :data-id="item.id" hover-class="pressed" aria-label="将这件想做的小事分享给微信好友" @tap.stop="prepareShare(item)"><AppIcon name="share" :size="14" /><text>分享</text></button>
        </view>
        <view v-else class="text-action">查看回忆<AppIcon name="chevron" :size="13" /></view>
      </view>
    </view>
    <text class="page-footer">爱恋存档 · 陪你把平凡的日子过成回忆</text>

    <view v-if="sheet" class="sheet-mask" @tap="closeSheet" @touchmove.stop.prevent />
    <view v-if="sheet" class="sheet">
      <view class="sheet__head"><text>{{ sheet === 'ideas' ? '情侣必做的 100 件小事' : sheet === 'edit' ? (selectedId ? '编辑小事' : '想一起做什么？') : sheet === 'complete' ? '把这一刻留住' : '我们的小事' }}</text><view class="sheet__close" role="button" aria-label="关闭" @tap="closeSheet">×</view></view>
      <scroll-view scroll-y class="sheet__body">
        <view class="sheet__inner">
          <template v-if="sheet === 'ideas'">
            <text class="muted">只挑你们喜欢的，生活没有必做题。</text>
            <view class="chips"><view v-for="item in ['全部', ...littleThingCategories]" :key="item" class="chip" :class="{ 'chip--active': category === item }" @tap="category = item">{{ item }}</view></view>
            <view v-for="idea in ideas" :key="idea.id" class="idea"><view><text class="idea__title">{{ idea.title }}</text><text class="scope">{{ idea.category }}</text></view><view v-if="things.items.some(item => item.ideaId === idea.id)" class="idea__added">已收藏</view><view v-else class="idea__add" role="button" :aria-label="`收藏${idea.title}`" @tap="openEditor(undefined, idea)"><AppIcon name="plus" :size="18" /></view></view>
          </template>
          <template v-else-if="sheet === 'edit'">
            <input v-model="form.title" maxlength="30" class="field" placeholder="例如：一起去海边看日落" /><text class="count">{{ form.title.length }}/30</text>
            <text class="field-label">属于哪一类</text><view class="chips"><view v-for="item in littleThingCategories" :key="item" class="chip" :class="{ 'chip--active': form.category === item }" @tap="form.category = item">{{ item }}</view></view>
            <text class="field-label">计划日期 <text class="optional">选填</text></text><view class="date-row"><picker mode="date" :value="form.plannedDate || todayString()" @change="form.plannedDate = $event.detail.value"><view class="date-field"><AppIcon name="calendar" :size="18" /><text>{{ form.plannedDate ? formatDate(form.plannedDate) : '还没想好，先放在心里' }}</text><AppIcon name="chevron" :size="12" /></view></picker><view v-if="form.plannedDate" class="text-action" @tap="form.plannedDate = ''">清除</view></view>
            <text class="field-label">一点小计划 <text class="optional">选填</text></text><textarea v-model="form.note" maxlength="300" class="textarea" placeholder="想去哪儿，想怎么度过这一天…" :adjust-position="true" /><text class="count">{{ form.note.length }}/300</text>
            <view class="visibility-setting">
              <view class="visibility-setting__main">
                <view class="visibility-setting__icon"><AppIcon :name="partnerVisibilityChecked ? 'heart' : 'lock'" :filled="partnerVisibilityChecked" :size="18" /></view>
                <view><text class="visibility-setting__title">对方可见</text><text class="visibility-setting__desc">{{ archive.activeRelationship ? (partnerVisibilityChecked ? `${archive.activeRelationship.partnerName} 可以一起查看` : '只有自己可以查看') : '绑定伴侣后才能共同查看' }}</text></view>
              </view>
              <view class="visibility-setting__toggle"><text>{{ partnerVisibilityChecked ? '已开启' : '未开启' }}</text><switch :checked="partnerVisibilityChecked" :disabled="!archive.activeRelationship" color="#cc8272" aria-label="是否对方可见" @change="togglePartnerVisibility" /></view>
            </view>
            <view class="action action--primary save" :class="{ disabled: busy }" role="button" @tap="saveThing">{{ archive.user.isLoggedIn ? (busy ? '正在保存…' : selectedId ? '保存修改' : '加入想做的清单') : '登录后保存这件小事' }}</view>
          </template>
          <template v-else-if="sheet === 'complete' && selected">
            <text class="completion-title">{{ selected.title }}</text><text class="muted">照片和感受可以留白，经历本身就很珍贵。</text>
            <text class="field-label">完成日期</text><picker mode="date" :value="form.completedDate" :end="todayString()" @change="form.completedDate = $event.detail.value"><view class="date-field"><AppIcon name="calendar" :size="18" /><text>{{ formatDate(form.completedDate) }}</text><AppIcon name="chevron" :size="12" /></view></picker>
            <text class="field-label">留一句感受 <text class="optional">选填</text></text><textarea v-model="form.memory" maxlength="1000" class="textarea" placeholder="最想记住的，是哪一个瞬间？" /><text class="count">{{ form.memory.length }}/1000</text>
            <text class="field-label">那一天的照片 <text class="optional">{{ form.images.length }}/3 · 单张不超过3MB</text></text>
            <view class="photos photos--edit"><view v-for="(image, index) in form.images" :key="form.imageIds[index] || image" class="photo"><image :src="image" mode="aspectFill" @tap="preview(form.images, image)" /><view class="photo__remove" aria-label="移除照片" @tap="removeDraftImage(index)">×</view></view><view v-if="form.images.length < 3" class="photo-add" role="button" @tap="chooseImages"><AppIcon name="plus" :size="26" /><text>添加照片</text></view></view>
            <LoadingIndicator v-if="busy" text="正在保存照片…" compact />
            <view class="action action--primary save" :class="{ disabled: busy }" role="button" @tap="saveCompletion">{{ busy ? '照片处理中…' : '收藏这份回忆' }}</view>
          </template>
          <template v-else-if="sheet === 'detail' && selected">
            <text class="tag">{{ selected.category }}</text><text class="completion-title">{{ selected.title }}</text><text class="muted">{{ scopeLabel(selected) }} · 由{{ selected.authorRole === 'me' ? '我' : selected.creatorName }}记录</text>
            <view class="detail-date"><AppIcon name="calendar" :size="18" /><text>{{ selected.completedDate ? `${formatDate(selected.completedDate)} · 已完成` : selected.plannedDate ? `${formatDate(selected.plannedDate)} · 计划去做` : '时间还没定，期待先收好' }}</text></view>
            <text v-if="selected.note" class="detail-copy">{{ selected.note }}</text>
            <template v-if="selected.memory || selected.images.length"><text class="field-label">{{ selected.completedDate ? '留下的回忆' : '之前保留的回忆' }}</text><text v-if="selected.memory" class="detail-copy">{{ selected.memory }}</text><view class="photos"><image v-for="image in selected.images" :key="image" :src="image" mode="aspectFill" @tap="preview(selected.images, image)" /></view></template>
            <view v-if="selected.completedDate || selected.canComplete" class="action action--primary save" role="button" @tap="openCompletion(selected)">{{ selected.completedDate ? '编辑这份回忆' : '我们完成啦' }}</view>
            <view v-if="selected.completedDate" class="memory-share-actions">
              <view class="action save share-action" :class="{ disabled: posterSharing }" role="button" hover-class="pressed" aria-label="预览海报并打开分享菜单" @tap="sharePoster(selected)"><view class="share-action__icon"><AppIcon name="share" :size="16" color="#ffffff" /></view><text>{{ posterSharing ? '生成中…' : '分享' }}</text></view>
            </view>
            <view v-if="selected.completedDate" class="action save" role="button" @tap="writeMood(selected)">记录这一刻的心情<AppIcon name="chevron" :size="14" /></view>
            <view v-if="selected.canEdit && selected.visibility !== 'partner' && archive.activeRelationship && (!selected.relationshipId || selected.relationshipId === archive.activeRelationship.id)" class="text-action detail-join" @tap="joinRelationship(selected)">设为对方可见</view>
            <view v-if="selected.canEdit || selected.canUndoCompletion || selected.canDelete" class="detail-actions"><view v-if="selected.canEdit" @tap="openEditor(selected)">编辑小事</view><view v-if="selected.canUndoCompletion" @tap="undo(selected)">撤销完成</view><view v-if="selected.canDelete" @tap="remove(selected)">移除</view></view>
          </template>
        </view>
      </scroll-view>
    </view>
    <!-- #ifdef MP-WEIXIN -->
    <canvas id="littleThingShareCanvas" type="2d" class="share-canvas" />
    <canvas id="littleThingPosterCanvas" type="2d" class="share-canvas poster-canvas" />
    <!-- #endif -->
  </view>
</template>

<style scoped lang="scss">
.little-things-page { padding-bottom: calc(50rpx + env(safe-area-inset-bottom)); }
.intro { padding: 12rpx 2rpx 30rpx; }.intro__title { display: block; margin: 18rpx 0 12rpx; font-size: 46rpx; font-weight: 750; }.muted { display: block; color: #95817b; font-size: 23rpx; line-height: 1.7; }
.journey { display: flex; gap: 20rpx; align-items: center; padding: 30rpx 24rpx; background: linear-gradient(120deg, #fffafa, #f9e4dd); }.journey__heart { display: flex; width: 84rpx; height: 84rpx; flex: none; align-items: center; justify-content: center; border-radius: 28rpx; background: #f8dcd2; color: #b16c5e; }.journey__copy { flex: 1; }.journey__label { color: #98776d; font-size: 21rpx; }.journey__number { display: flex; align-items: baseline; gap: 12rpx; margin-top: 6rpx; color: #a36455; }.journey__number text:first-child { font-size: 52rpx; font-weight: 750; }.journey__number text:last-child { font-size: 23rpx; }.journey__pending { display: flex; flex-direction: column; align-items: center; gap: 5rpx; color: #9d837a; font-size: 20rpx; }.journey__pending text:first-child { font-size: 30rpx; }
.actions { display: flex; gap: 18rpx; margin-top: 28rpx; }.action { display: flex; min-height: 82rpx; padding: 10rpx 20rpx; box-sizing: border-box; gap: 12rpx; align-items: center; justify-content: center; border: 1rpx solid #edd6ce; border-radius: 24rpx; background: #fffaf8; color: #a3675c; font-size: 25rpx; font-weight: 600; line-height: 1.4; }.actions .action { flex: 1; }.action--primary { background: #cc8272; color: white; border-color: #cc8272; }.pressed { opacity: .72; }.disabled { opacity: .5; }
.tabs { display: flex; padding: 6rpx; gap: 8rpx; border-radius: 22rpx; background: #f1e6e1; margin: 30rpx 0 24rpx; }.tab { display: flex; height: 68rpx; align-items: center; justify-content: center; flex: 1; border-radius: 18rpx; color: #9a837b; font-size: 25rpx; }.tab--active { background: white; color: #985f54; font-weight: 700; box-shadow: 0 4rpx 10rpx #ac827015; }
.empty { padding: 50rpx 26rpx; text-align: center; }.empty__icon { color: #c89482; display: flex; justify-content: center; margin-bottom: 20rpx; }.empty__title { display: block; font-size: 29rpx; font-weight: 600; margin-bottom: 12rpx; }.empty .text-action { margin-top: 28rpx; justify-content: center; }.empty .action { margin-top: 20rpx; }
.thing { margin-bottom: 20rpx; padding: 26rpx; }.thing__top,.thing__footer { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; }.tag { display: inline-block; padding: 7rpx 14rpx; border-radius: 12rpx; background: #fbede6; color: #b7806d; font-size: 20rpx; }.scope { display: block; color: #aa968e; font-size: 20rpx; }.thing__title { display: block; font-size: 30rpx; font-weight: 650; margin: 20rpx 0 12rpx; overflow-wrap: anywhere; }.thing__date { font-size: 22rpx; color: #9d8177; }.thing__memory { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 24rpx; color: #7d6860; margin-top: 18rpx; line-height: 1.7; }.thing__footer { border-top: 1rpx solid #f2e8e1; margin-top: 22rpx; padding-top: 18rpx; }.thing__footer-actions { display: flex; flex: none; align-items: center; gap: 10rpx; }.complete-action,.thing-share-action { display: flex; min-height: 52rpx; box-sizing: border-box; align-items: center; justify-content: center; gap: 7rpx; padding: 9rpx 16rpx; border-radius: 99rpx; color: #a16a5b; font-size: 21rpx; line-height: 1; }.complete-action { background: #f9e9e2; }.thing-share-action { margin: 0; border: 1rpx solid #ead4cc; background: #fffaf8; font-weight: 400; }.thing-share-action::after { border: 0; }.text-action { display: flex; align-items: center; gap: 6rpx; color: #b17465; font-size: 23rpx; }.page-footer { display: block; padding: 30rpx 0; text-align: center; color: #b09c95; font-size: 20rpx; }
.sheet-mask { position: fixed; inset: 0; background: rgba(60, 43, 39, .32); z-index: 100; }.sheet { position: fixed; bottom: 0; left: 0; right: 0; z-index: 101; height: 80vh; background: #fffaf7; border-radius: 36rpx 36rpx 0 0; }.sheet__head { display: flex; align-items: center; justify-content: space-between; padding: 28rpx 30rpx 14rpx; gap: 10rpx; font-size: 30rpx; font-weight: 700; }.sheet__close { display: flex; flex: none; width: 62rpx; height: 62rpx; align-items: center; justify-content: center; color: #a48479; background: #f4e8e0; border-radius: 50%; font-size: 36rpx; font-weight: 400; }.sheet__body { height: calc(80vh - 104rpx); }.sheet__inner { padding: 8rpx 30rpx calc(40rpx + env(safe-area-inset-bottom)); }
.chips { display: flex; flex-wrap: wrap; gap: 14rpx; margin: 20rpx 0; }.chip { display: flex; min-height: 62rpx; padding: 0 22rpx; align-items: center; justify-content: center; border: 1rpx solid #ebded6; border-radius: 99rpx; background: white; color: #9d867b; font-size: 23rpx; box-sizing: border-box; }.chip--active { background: #f9e6db; border-color: #d6a18c; color: #a46d56; }.idea { display: flex; align-items: center; justify-content: space-between; padding: 24rpx 0; border-bottom: 1rpx solid #efe3dc; gap: 12rpx; }.idea__title { display: block; font-size: 26rpx; margin-bottom: 8rpx; }.idea__add { display: flex; flex: none; height: 60rpx; width: 60rpx; align-items: center; justify-content: center; border-radius: 20rpx; background: #f7e7df; color: #b17b64; }.idea__added { font-size: 22rpx; color: #b8a499; }
.field-label { display: block; font-size: 26rpx; font-weight: 600; margin: 28rpx 0 16rpx; }.optional { color: #b3a098; font-size: 21rpx; font-weight: 400; }.field { height: 82rpx; border-bottom: 1rpx solid #ebded6; font-size: 27rpx; }.count { display: block; text-align: right; color: #b4a49c; font-size: 20rpx; margin-top: 8rpx; }.date-row { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; }.date-row picker { flex: 1; }.date-field { display: flex; min-height: 78rpx; padding: 8rpx 18rpx; gap: 12rpx; align-items: center; justify-content: center; border-radius: 18rpx; background: #f5eae3; color: #9c7968; font-size: 23rpx; box-sizing: border-box; }.textarea { box-sizing: border-box; background: white; border: 1rpx solid #eee2da; border-radius: 20rpx; width: 100%; height: 180rpx; padding: 20rpx; font-size: 25rpx; line-height: 1.6; }.save { margin-top: 28rpx; }.completion-title { display: block; font-size: 32rpx; font-weight: 700; margin: 22rpx 0 12rpx; overflow-wrap: anywhere; }
.visibility-setting { display: flex; min-height: 100rpx; margin-top: 28rpx; padding: 20rpx 18rpx; box-sizing: border-box; align-items: center; justify-content: space-between; gap: 16rpx; border: 1rpx solid #eee2da; border-radius: 20rpx; background: #fff; }.visibility-setting__main,.visibility-setting__toggle { display: flex; align-items: center; }.visibility-setting__main { min-width: 0; gap: 14rpx; }.visibility-setting__icon { display: flex; width: 58rpx; height: 58rpx; flex: none; align-items: center; justify-content: center; border-radius: 18rpx; background: #f9e9e2; color: #a86f62; }.visibility-setting__title,.visibility-setting__desc { display: block; }.visibility-setting__title { color: #67514c; font-size: 24rpx; font-weight: 650; }.visibility-setting__desc { margin-top: 5rpx; color: #a18d86; font-size: 19rpx; line-height: 1.4; }.visibility-setting__toggle { flex: none; gap: 4rpx; color: #a59088; font-size: 18rpx; }.visibility-setting__toggle switch { transform: scale(.72); transform-origin: right center; }
.photos { display: flex; gap: 12rpx; margin-top: 20rpx; }.photos > image,.photo,.photo-add { width: 30%; height: 170rpx; border-radius: 18rpx; overflow: hidden; }.photo { position: relative; }.photo image { height: 100%; width: 100%; }.photo__remove { position: absolute; right: 0; top: 0; display: flex; width: 46rpx; height: 46rpx; align-items: center; justify-content: center; background: #6d514cbb; color: white; font-size: 32rpx; }.photo-add { display: flex; flex-direction: column; gap: 12rpx; align-items: center; justify-content: center; box-sizing: border-box; border: 2rpx dashed #e5cbbd; color: #b2816d; font-size: 21rpx; }.detail-date { display: flex; align-items: center; gap: 12rpx; padding: 24rpx 0; color: #a27865; font-size: 24rpx; }.detail-copy { display: block; white-space: pre-wrap; overflow-wrap: anywhere; color: #846d62; font-size: 26rpx; line-height: 1.8; }.detail-actions { display: flex; justify-content: space-around; margin-top: 30rpx; color: #ad8272; font-size: 23rpx; }.detail-actions > view { padding: 18rpx; }.detail-join { margin-top: 30rpx; justify-content: center; }
.memory-share-actions { display: flex; gap: 16rpx; margin-top: 28rpx; }
.memory-share-actions .share-action { flex: 1; min-width: 0; margin-top: 0; }
.share-action { width: 100%; margin-bottom: 0; padding-right: 14rpx; padding-left: 14rpx; background: linear-gradient(135deg, #fff8f4, #f9e7e2); border-color: #e8c8bf; color: #995e54; line-height: 1.4; }
.share-action::after { border: 0; }
.share-action__icon { display: flex; width: 46rpx; height: 46rpx; flex: none; align-items: center; justify-content: center; border-radius: 50%; background: linear-gradient(145deg, #db8878, #c56e60); box-shadow: 0 5rpx 12rpx rgba(176, 91, 77, .2); }
.share-canvas { position: fixed; z-index: -1; left: -700px; top: -900px; width: 500px; height: 400px; pointer-events: none; opacity: .01; }
.poster-canvas { width: 600px; height: 980px; }
</style>
