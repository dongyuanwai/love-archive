import { API_BASE_URL } from '@/config/env'
import { resolveAssetUrl } from '@/utils/assets'
import { apiRequest } from './request'
import { getAccessToken } from './token'

export interface CurrentRelationshipResponse {
  active: boolean
  relationship: {
    id: string
    startedAt: string
    togetherSince: string | null
    partner: {
      id: string
      nickname: string
      avatarUrl: string | null
    } | null
    stats: {
      daysTogether: number
      sharedMoodCount: number
      responseCount: number
    }
  } | null
}

export interface RelationshipInvite {
  code: string
  expiresAt: string
}

export interface TogetherDayResponse {
  date: string
}

export type RelationshipCoverResponse = {
  mode: 'default'
} | {
  mode: 'custom'
  id: string
  url: string
  mimeType: string
  sizeBytes: number
  sharedWithPartner: boolean
  updatedAt: string
}

export function getCurrentRelationship(): Promise<CurrentRelationshipResponse> {
  return apiRequest<CurrentRelationshipResponse>({ path: '/relationships/current' })
}

export function createRelationshipInvite(): Promise<RelationshipInvite> {
  return apiRequest<RelationshipInvite>({
    path: '/relationships/invites',
    method: 'POST',
  })
}

export function acceptRelationshipInvite(code: string): Promise<{ id: string; startedAt: string }> {
  return apiRequest({
    path: '/relationships/invites/accept',
    method: 'POST',
    data: { code: code.trim().toUpperCase() },
  })
}

export function unbindCurrentRelationship(): Promise<{ success: boolean; endedAt: string }> {
  return apiRequest({
    path: '/relationships/current',
    method: 'DELETE',
  })
}

export function updateTogetherDay(date: string): Promise<TogetherDayResponse> {
  return apiRequest<TogetherDayResponse>({
    path: '/relationships/current/together-day',
    method: 'PUT',
    data: { date },
  })
}

export function clearTogetherDay(): Promise<{ success: boolean }> {
  return apiRequest<{ success: boolean }>({
    path: '/relationships/current/together-day',
    method: 'DELETE',
  })
}

export async function getRelationshipCover(): Promise<RelationshipCoverResponse> {
  const result = await apiRequest<RelationshipCoverResponse>({ path: '/relationships/current/cover' })
  return result.mode === 'custom' ? { ...result, url: resolveAssetUrl(result.url) } : result
}

const relationshipCoverError = (data: unknown) => {
  if (!data || typeof data !== 'object') return '封面上传失败'
  const message = (data as { message?: string | string[] }).message
  return Array.isArray(message) ? message.join('；') : message || '封面上传失败'
}

export function uploadRelationshipCover(filePath: string, shareWithPartner: boolean): Promise<RelationshipCoverResponse> {
  const accessToken = getAccessToken()
  if (!accessToken) return Promise.reject(new Error('请先登录'))
  return new Promise((resolve, reject) => {
    uni.uploadFile({
      url: `${API_BASE_URL}/relationships/current/cover`,
      filePath,
      name: 'image',
      formData: { shareWithPartner: String(shareWithPartner) },
      header: { Authorization: `Bearer ${accessToken}` },
      success: (response) => {
        let data: unknown
        try { data = JSON.parse(response.data) as unknown }
        catch { reject(new Error('封面上传响应异常')); return }
        if (response.statusCode >= 200 && response.statusCode < 300) {
          const result = data as RelationshipCoverResponse
          resolve(result.mode === 'custom' ? { ...result, url: resolveAssetUrl(result.url) } : result)
          return
        }
        reject(new Error(relationshipCoverError(data)))
      },
      fail: () => reject(new Error('封面上传失败，请检查网络')),
    })
  })
}

export function resetRelationshipCover(shareWithPartner: boolean): Promise<{ mode: 'default' }> {
  return apiRequest({
    path: `/relationships/current/cover?shareWithPartner=${shareWithPartner}`,
    method: 'DELETE',
  })
}
