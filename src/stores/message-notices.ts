import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { listMessages, markAllMessagesRead, markMessageRead } from '@/api/messages'
import type { MessageNotice } from '@/types/message-notice'
import { useArchiveStore } from './archive'

export const useMessageNoticesStore = defineStore('message-notices', () => {
  const archive = useArchiveStore()
  const items = ref<MessageNotice[]>([])
  const unreadCount = ref(0)
  const page = ref(1)
  const total = ref(0)
  const loading = ref(false)
  const loadingMore = ref(false)
  const loaded = ref(false)
  const error = ref('')
  const context = computed(() => archive.user.isLoggedIn ? archive.user.id || '' : '')
  let requestId = 0

  const unread = computed(() => items.value.filter((item) => !item.isRead))
  const hasMore = computed(() => items.value.length < total.value)

  const reset = () => {
    requestId += 1
    items.value = []
    unreadCount.value = 0
    page.value = 1
    total.value = 0
    loading.value = false
    loadingMore.value = false
    loaded.value = false
    error.value = ''
  }

  watch(context, (value, oldValue) => {
    if (!value || value !== oldValue) reset()
  }, { flush: 'sync' })

  const load = async (showLoading = false) => {
    if (!context.value) {
      reset()
      return
    }
    const currentRequestId = ++requestId
    loading.value = true
    if (showLoading) loaded.value = false
    error.value = ''
    try {
      const result = await listMessages({ page: 1, pageSize: 20 })
      if (currentRequestId !== requestId || !context.value) return
      items.value = result.items
      unreadCount.value = result.unreadCount
      page.value = result.pagination.page
      total.value = result.pagination.total
      loaded.value = true
    } catch (loadError) {
      if (currentRequestId !== requestId) return
      error.value = loadError instanceof Error ? loadError.message : '消息加载失败'
    } finally {
      if (currentRequestId === requestId) loading.value = false
    }
  }

  const loadMore = async () => {
    if (!context.value || loading.value || loadingMore.value || !hasMore.value) return
    loadingMore.value = true
    error.value = ''
    try {
      const result = await listMessages({ page: page.value + 1, pageSize: 20 })
      const existingIds = new Set(items.value.map((item) => `${item.kind}:${item.id}`))
      items.value.push(...result.items.filter((item) => !existingIds.has(`${item.kind}:${item.id}`)))
      unreadCount.value = result.unreadCount
      page.value = result.pagination.page
      total.value = result.pagination.total
    } catch (loadError) {
      error.value = loadError instanceof Error ? loadError.message : '更多消息加载失败'
    } finally {
      loadingMore.value = false
    }
  }

  const markRead = async (item: MessageNotice) => {
    if (item.isRead) return
    await markMessageRead(item.kind, item.id)
    item.isRead = true
    unreadCount.value = Math.max(0, unreadCount.value - 1)
  }

  const markRecordRead = async (recordId: string) => {
    const recordMessages = items.value.filter((item) => item.recordId && item.recordId === recordId && !item.isRead)
    await Promise.all(recordMessages.map((item) => markRead(item)))
  }

  const markAllRead = async () => {
    await markAllMessagesRead()
    items.value.forEach((item) => { item.isRead = true })
    unreadCount.value = 0
  }

  return {
    items,
    unread,
    unreadCount,
    loading,
    loadingMore,
    loaded,
    error,
    hasMore,
    load,
    loadMore,
    markRead,
    markRecordRead,
    markAllRead,
    reset,
  }
})
