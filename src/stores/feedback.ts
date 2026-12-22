import { ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { getMySuggestions, markFeedbackRead, type FeedbackNote, type ReplyVersion } from '@/api/suggestions'
import { useArchiveStore } from './archive'

export const useFeedbackStore = defineStore('feedback', () => {
  const archive = useArchiveStore()
  const notes = ref<FeedbackNote[]>([])
  const hasUnread = ref(false)
  const nextCursor = ref<string | null>(null)
  const loading = ref(false)
  const failed = ref(false)
  const pending = new Map<string, string>()
  let version = 0
  let reading = false

  watch(() => archive.user.isLoggedIn ? archive.user.id : null, () => {
    version++
    pending.clear()
    notes.value = []
    nextCursor.value = null
    hasUnread.value = loading.value = failed.value = false
  }, { flush: 'sync' })

  const load = async (reset = false) => {
    if (!reset && (loading.value || !nextCursor.value)) return
    const request = ++version
    if (reset) {
      notes.value = []
      nextCursor.value = null
    }
    loading.value = true
    failed.value = false
    try {
      const result = await getMySuggestions(nextCursor.value || undefined)
      if (request !== version) return
      notes.value = [...notes.value, ...result.items]
      nextCursor.value = result.nextCursor
      hasUnread.value = result.hasUnreadFeedback
    } catch {
      if (request === version) failed.value = true
    } finally {
      if (request === version) loading.value = false
    }
  }

  // 合并同一屏的回信，依次上报，避免多个已读响应乱序覆盖红点。
  const flushRead = async () => {
    while (pending.size) {
      const items = Array.from(pending).slice(0, 50).map(([id, repliedAt]) => ({ id, repliedAt }))
      items.forEach(item => pending.delete(item.id))
      const userId = archive.user.id
      try {
        const result = await markFeedbackRead(items)
        if (userId !== archive.user.id || !archive.user.isLoggedIn) continue
        hasUnread.value = result.hasUnreadFeedback
        for (const item of items) {
          const note = notes.value.find(row => row.id === item.id && row.repliedAt === item.repliedAt)
          if (note) note.readAt = new Date().toISOString()
        }
      } catch {
        // 保留未读，重新进入历史页时再试。
      }
    }
    reading = false
  }

  const seen = ({ id, repliedAt }: ReplyVersion) => {
    pending.set(id, repliedAt)
    if (reading) return
    reading = true
    setTimeout(flushRead, 80)
  }

  return { notes, hasUnread, nextCursor, loading, failed, load, seen }
})
