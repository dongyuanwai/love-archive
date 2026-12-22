import { apiRequest } from './request'
import { resolveAssetUrl } from '@/utils/assets'

const APP_VERSION = '0.1.0'

export type SuggestionType = 'ISSUE' | 'SUGGESTION'

export interface SuggestionSubmitResult {
  id: string
  createdAt: string
}

export interface FeedbackNote {
  id: string
  content: string
  createdAt: string
  reply: string | null
  repliedAt: string | null
  readAt?: string | null
}

export interface SuggestionListItem extends FeedbackNote {
  type: SuggestionType
  appVersion: string | null
  user: {
    id: string
    nickname: string
    avatarUrl: string | null
  }
}

export interface SuggestionListResult {
  items: SuggestionListItem[]
  nextCursor: string | null
}

interface SuggestionListQuery {
  type?: SuggestionType
  cursor?: string
  limit?: number
}

export function submitSuggestion(content: string): Promise<SuggestionSubmitResult> {
  return apiRequest<SuggestionSubmitResult>({
    path: '/suggestions',
    method: 'POST',
    data: {
      content: content.trim(),
      appVersion: APP_VERSION,
    },
  })
}

export function getMySuggestions(cursor?: string) {
  return apiRequest<{ items: FeedbackNote[]; nextCursor: string | null; hasUnreadFeedback: boolean }>({
    path: '/suggestions/mine',
    data: { ...(cursor ? { cursor } : {}), limit: 20 },
  })
}

export interface ReplyVersion {
  id: string
  repliedAt: string
}

export function replySuggestion(id: string, reply: string) {
  return apiRequest<ReplyVersion & { reply: string }>({
    path: `/suggestions/${id}/reply`,
    method: 'PATCH',
    data: { reply: reply.trim() },
  })
}

export function markFeedbackRead(items: ReplyVersion[]) {
  return apiRequest<{ count: number; hasUnreadFeedback: boolean }>({
    path: '/suggestions/read',
    method: 'PATCH',
    data: { items },
  })
}

export async function getSuggestionList(query: SuggestionListQuery = {}): Promise<SuggestionListResult> {
  const result = await apiRequest<SuggestionListResult>({
    path: '/suggestions',
    data: {
      ...(query.type ? { type: query.type } : {}),
      ...(query.cursor ? { cursor: query.cursor } : {}),
      limit: query.limit || 20,
    },
  })
  return {
    ...result,
    items: result.items.map((item) => ({
      ...item,
      user: {
        ...item.user,
        avatarUrl: resolveAssetUrl(item.user.avatarUrl),
      },
    })),
  }
}
