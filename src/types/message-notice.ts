import type { MoodKind } from './domain'

export type MessageNoticeKind = 'reaction' | 'comment' | 'cover'
export type MessageReactionType = 'celebrate' | 'hug'

export interface MessageNotice {
  id: string
  kind: MessageNoticeKind
  recordId?: string
  mood?: MoodKind
  partnerName: string
  partnerAvatarUrl: string
  messageContent: string
  moodContent?: string
  recordDate?: string
  createdAt: string
  isRead: boolean
  reactionType?: MessageReactionType
}
