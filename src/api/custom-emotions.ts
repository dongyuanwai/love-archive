import { apiRequest } from './request'
import type { MoodKind } from '@/types/domain'

export interface CustomEmotion {
  id: string
  mood: Uppercase<MoodKind>
  word: string
}

const path = '/custom-emotions'

export const getCustomEmotions = () => apiRequest<{ items: CustomEmotion[] }>({ path })

export const createCustomEmotion = (mood: MoodKind, word: string) =>
  apiRequest<CustomEmotion>({ path, method: 'POST', data: { mood: mood.toUpperCase(), word } })

export const deleteCustomEmotion = (id: string) =>
  apiRequest<{ success: true }>({ path: `${path}/${encodeURIComponent(id)}`, method: 'DELETE' })
