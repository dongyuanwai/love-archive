import { API_BASE_URL } from '@/config/env'
import type { Visibility } from '@/types/domain'
import { resolveAssetUrl } from '@/utils/assets'
import { apiRequest } from './request'
import { getAccessToken } from './token'

export const littleThingCategories = ['日常陪伴', '约会出行', '居家时光', '留下回忆', '异地也能做'] as const
export type LittleThingCategory = typeof littleThingCategories[number]
export type LittleThingAuthorRole = 'me' | 'partner'

export interface LittleThing {
  id: string
  creatorId: string
  creatorName: string
  creatorAvatarUrl: string
  authorRole: LittleThingAuthorRole
  relationshipId: string | null
  visibility: Visibility
  ideaId?: string
  title: string
  category: LittleThingCategory
  plannedDate: string
  note: string
  completedDate: string
  completedByRole: LittleThingAuthorRole | null
  memory: string
  images: string[]
  imageIds: string[]
  canEdit: boolean
  canDelete: boolean
  canComplete: boolean
  canUndoCompletion: boolean
  createdAt: string
  updatedAt: string
}

type ApiLittleThingCategory = 'daily_companionship' | 'date_outing' | 'home_time' | 'keep_memories' | 'long_distance'

interface ApiLittleThing {
  id: string
  creatorId: string
  relationshipId: string | null
  ideaId: string | null
  title: string
  category: ApiLittleThingCategory
  plannedDate: string | null
  note: string
  visibility: 'private' | 'partner'
  completedDate: string | null
  memory: string
  creator: { id: string; nickname: string; avatarUrl: string | null }
  authorRole: LittleThingAuthorRole
  completedByRole: LittleThingAuthorRole | null
  images: Array<{ id: string; url: string }>
  canEdit: boolean
  canDelete: boolean
  canComplete: boolean
  canUndoCompletion: boolean
  createdAt: string
  updatedAt: string
}

interface LittleThingListResponse {
  items: ApiLittleThing[]
  pagination: { page: number; pageSize: number; total: number }
}

export interface LittleThingDraft {
  title: string
  category: LittleThingCategory
  plannedDate: string
  note: string
  visibility: Visibility
  ideaId?: string
}

export interface LittleThingCompletion {
  completedDate: string
  memory: string
  imageIds: string[]
}

const requestCategories: Record<LittleThingCategory, string> = {
  日常陪伴: 'DAILY_COMPANIONSHIP',
  约会出行: 'DATE_OUTING',
  居家时光: 'HOME_TIME',
  留下回忆: 'KEEP_MEMORIES',
  异地也能做: 'LONG_DISTANCE',
}

const responseCategories: Record<ApiLittleThingCategory, LittleThingCategory> = {
  daily_companionship: '日常陪伴',
  date_outing: '约会出行',
  home_time: '居家时光',
  keep_memories: '留下回忆',
  long_distance: '异地也能做',
}

const toLittleThing = (item: ApiLittleThing): LittleThing => ({
  id: item.id,
  creatorId: item.creatorId,
  creatorName: item.creator.nickname,
  creatorAvatarUrl: resolveAssetUrl(item.creator.avatarUrl),
  authorRole: item.authorRole,
  relationshipId: item.relationshipId,
  visibility: item.visibility,
  ideaId: item.ideaId || undefined,
  title: item.title,
  category: responseCategories[item.category],
  plannedDate: item.plannedDate?.slice(0, 10) || '',
  note: item.note || '',
  completedDate: item.completedDate?.slice(0, 10) || '',
  completedByRole: item.completedByRole,
  memory: item.memory || '',
  images: item.images.map((image) => resolveAssetUrl(image.url)),
  imageIds: item.images.map((image) => image.id),
  canEdit: item.canEdit,
  canDelete: item.canDelete,
  canComplete: item.canComplete,
  canUndoCompletion: item.canUndoCompletion,
  createdAt: item.createdAt,
  updatedAt: item.updatedAt,
})

const toRequestDraft = (input: LittleThingDraft) => ({
  title: input.title,
  category: requestCategories[input.category],
  plannedDate: input.plannedDate || null,
  note: input.note || null,
  visibility: input.visibility.toUpperCase(),
  ...(input.ideaId !== undefined ? { ideaId: input.ideaId || null } : {}),
})

const uploadErrorMessage = (data: unknown) => {
  if (!data || typeof data !== 'object') return '图片上传失败'
  const message = (data as { message?: string | string[] }).message
  return Array.isArray(message) ? message.join('；') : message || '图片上传失败'
}

export const uploadLittleThingImage = (filePath: string): Promise<{ id: string }> => {
  const accessToken = getAccessToken()
  if (!accessToken) return Promise.reject(new Error('请先登录'))
  return new Promise((resolve, reject) => {
    uni.uploadFile({
      url: `${API_BASE_URL}/little-things/images`,
      filePath,
      name: 'image',
      header: { Authorization: `Bearer ${accessToken}` },
      success: (response) => {
        let data: unknown
        try {
          data = JSON.parse(response.data) as unknown
        } catch {
          reject(new Error('图片上传响应异常'))
          return
        }
        if (response.statusCode >= 200 && response.statusCode < 300) {
          const id = (data as { id?: string }).id
          if (id) resolve({ id })
          else reject(new Error('图片上传响应缺少 ID'))
          return
        }
        reject(new Error(uploadErrorMessage(data)))
      },
      fail: (error) => {
        const detail = error.errMsg || ''
        reject(new Error(/file|path/i.test(detail)
          ? '图片文件已失效，请重新选择'
          : '图片上传失败，请检查网络'))
      },
    })
  })
}

export const deletePendingLittleThingImage = (id: string) => apiRequest<{ success: boolean }>({
  path: `/little-things/images/${encodeURIComponent(id)}`,
  method: 'DELETE',
})

export const createLittleThing = async (input: LittleThingDraft) => toLittleThing(
  await apiRequest<ApiLittleThing>({ path: '/little-things', method: 'POST', data: toRequestDraft(input) }),
)

export const updateLittleThing = async (id: string, input: LittleThingDraft) => toLittleThing(
  await apiRequest<ApiLittleThing>({
    path: `/little-things/${encodeURIComponent(id)}`,
    method: 'PATCH',
    data: toRequestDraft(input),
  }),
)

export const completeLittleThing = async (id: string, input: LittleThingCompletion) => toLittleThing(
  await apiRequest<ApiLittleThing>({
    path: `/little-things/${encodeURIComponent(id)}/completion`,
    method: 'PUT',
    data: input,
  }),
)

export const undoLittleThingCompletion = async (id: string) => toLittleThing(
  await apiRequest<ApiLittleThing>({
    path: `/little-things/${encodeURIComponent(id)}/completion`,
    method: 'DELETE',
  }),
)

export const deleteLittleThing = (id: string) => apiRequest<{ success: boolean }>({
  path: `/little-things/${encodeURIComponent(id)}`,
  method: 'DELETE',
})

export const getLittleThing = async (id: string) => toLittleThing(
  await apiRequest<ApiLittleThing>({ path: `/little-things/${encodeURIComponent(id)}` }),
)

export const listAllLittleThings = async () => {
  const items: LittleThing[] = []
  const pageSize = 50
  let page = 1
  let total = 0
  do {
    const result = await apiRequest<LittleThingListResponse>({
      path: `/little-things?scope=all&status=all&page=${page}&pageSize=${pageSize}`,
    })
    items.push(...result.items.map(toLittleThing))
    total = result.pagination.total
    page += 1
    if (!result.items.length) break
  } while (items.length < total)
  return items
}
