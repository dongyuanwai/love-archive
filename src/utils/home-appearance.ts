export type HomeVersion = 'classic' | 'modern'
export interface HomeCover {
  mode: 'default' | 'custom'
  localMode?: 'default' | 'custom'
  imagePath: string
  remoteUrl?: string
  sourcePath: string
  offsetX: number
  offsetY: number
  scale: number
  isCropped: boolean
  cropVersion: 1 | 2
  remoteId?: string
  sharedWithPartner: boolean
}

const versionKey = 'love-archive:home-version'
const coverKey = 'love-archive:home-cover'
const userKey = (key: string, userId?: string) => userId ? `${key}:${userId}` : ''

const readScopedValue = (key: string, userId?: string) => {
  const scopedKey = userKey(key, userId)
  if (!scopedKey) return undefined
  const scoped = uni.getStorageSync(scopedKey)
  if (scoped) return scoped
  const legacy = uni.getStorageSync(key)
  if (!legacy) return undefined
  uni.setStorageSync(scopedKey, legacy)
  uni.removeStorageSync(key)
  return legacy
}

export const createDefaultHomeCover = (): HomeCover => ({
  mode: 'default',
  imagePath: '',
  sourcePath: '',
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  isCropped: false,
  cropVersion: 2,
  sharedWithPartner: false,
})

export const readHomeVersion = (userId?: string): HomeVersion => {
  try { return readScopedValue(versionKey, userId) === 'modern' ? 'modern' : 'classic' }
  catch { return 'classic' }
}

export const readHomeCover = (userId?: string): HomeCover => {
  try {
    const value = readScopedValue(coverKey, userId)
    if (!value || typeof value === 'string') return createDefaultHomeCover()
    if (!['custom', 'default'].includes(value.mode) || typeof value.imagePath !== 'string') return createDefaultHomeCover()
    if (value.mode === 'custom' && !value.imagePath) return createDefaultHomeCover()
    return {
      mode: value.mode,
      localMode: value.localMode === 'default' || value.localMode === 'custom' ? value.localMode : undefined,
      imagePath: value.imagePath,
      remoteUrl: typeof value.remoteUrl === 'string' ? value.remoteUrl : undefined,
      sourcePath: typeof value.sourcePath === 'string' && value.sourcePath ? value.sourcePath : value.imagePath,
      offsetX: Number.isFinite(value.offsetX) ? value.offsetX : 0,
      offsetY: Number.isFinite(value.offsetY) ? value.offsetY : 0,
      scale: Number.isFinite(value.scale) ? Math.min(3, Math.max(1, value.scale)) : 1,
      isCropped: value.isCropped === true,
      cropVersion: value.cropVersion === 2 ? 2 : 1,
      remoteId: typeof value.remoteId === 'string' ? value.remoteId : undefined,
      sharedWithPartner: value.sharedWithPartner === true,
    }
  } catch { return createDefaultHomeCover() }
}

export const saveHomeVersion = (value: HomeVersion, userId?: string) => {
  const key = userKey(versionKey, userId)
  if (!key) return
  uni.setStorageSync(key, value)
}
export const saveHomeCover = (value: HomeCover, userId?: string) => {
  const key = userKey(coverKey, userId)
  if (!key) return
  uni.setStorageSync(key, value)
}
