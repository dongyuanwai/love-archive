import { resolveAssetUrl } from '@/utils/assets'
import type { MessageNotice, MessageNoticeKind } from '@/types/message-notice'
import { apiRequest } from './request'

interface ApiMessage {
  id: string
  kind: 'REACTION' | 'COMMENT' | 'COVER'
  reactionType?: 'CELEBRATE' | 'HUG'
  label?: string
  commentContent?: string
  messageContent?: string
  createdAt: string
  isRead: boolean
  actor: {
    id: string
    nickname: string
    avatarUrl: string | null
  }
  mood?: {
    id: string
    mood: 'HAPPY' | 'SAD'
    emotion: string
    content: string
    recordDate: string
  }
}

interface ApiMessagePage {
  items: ApiMessage[]
  unreadCount: number
  pagination: {
    page: number
    pageSize: number
    total: number
  }
}

export interface MessagePage {
  items: MessageNotice[]
  unreadCount: number
  pagination: ApiMessagePage['pagination']
}

const toMessageNotice = (item: ApiMessage): MessageNotice => {
  if (item.kind === 'COVER') {
    return {
      id: item.id,
      kind: 'cover',
      partnerName: item.actor.nickname || 'TA',
      partnerAvatarUrl: resolveAssetUrl(item.actor.avatarUrl),
      messageContent: item.messageContent || 'TA 为你们换了一张情侣特别版封面',
      createdAt: item.createdAt,
      isRead: item.isRead,
    }
  }
  if (!item.mood) throw new Error('消息缺少心情信息')
  return {
    id: item.id,
    kind: item.kind === 'COMMENT' ? 'comment' : 'reaction',
    recordId: item.mood.id,
    mood: item.mood.mood === 'HAPPY' ? 'happy' : 'sad',
    partnerName: item.actor.nickname || 'TA',
    partnerAvatarUrl: resolveAssetUrl(item.actor.avatarUrl),
    messageContent: item.kind === 'COMMENT'
      ? item.commentContent || '回复了你的心情'
      : item.label || (item.reactionType === 'CELEBRATE' ? '为你开心' : '抱抱'),
    moodContent: item.mood.content,
    recordDate: item.mood.recordDate.slice(0, 10),
    createdAt: item.createdAt,
    isRead: item.isRead,
    reactionType: item.reactionType
      ? (item.reactionType === 'CELEBRATE' ? 'celebrate' : 'hug')
      : undefined,
  }
}

export async function listMessages(options: {
  page?: number
  pageSize?: number
  unreadOnly?: boolean
} = {}): Promise<MessagePage> {
  const page = options.page || 1
  const pageSize = options.pageSize || 20
  const unreadOnly = options.unreadOnly || false
  const result = await apiRequest<ApiMessagePage>({
    path: `/messages?page=${page}&pageSize=${pageSize}&unreadOnly=${unreadOnly}`,
  })
  return {
    items: result.items.map(toMessageNotice),
    unreadCount: result.unreadCount,
    pagination: result.pagination,
  }
}

export function markMessageRead(kind: MessageNoticeKind, id: string) {
  return apiRequest<{ success: boolean; readAt: string }>({
    path: `/messages/${kind}/${encodeURIComponent(id)}/read`,
    method: 'PATCH',
  })
}

export function markAllMessagesRead() {
  return apiRequest<{ success: boolean; updatedCount: number }>({
    path: '/messages/read-all',
    method: 'PATCH',
  })
}
