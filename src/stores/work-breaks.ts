import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { ApiError } from '@/api/request'
import { createWorkBreak, getWorkBreakToday, updateWorkBreakSharing, type WorkBreakToday } from '@/api/work-breaks'
import { useArchiveStore } from '@/stores/archive'
import { emptyWorkBreakCounts, todayWorkBreakInShanghai, type BreakKey } from '@/utils/work-breaks'

const createClientEventId = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, character => {
  const random = Math.floor(Math.random() * 16)
  return (character === 'x' ? random : (random & 3) | 8).toString(16)
})

export const useWorkBreaksStore = defineStore('work-breaks', () => {
  const archive = useArchiveStore()
  const userId = computed(() => archive.user.isLoggedIn ? archive.user.id : undefined)
  const snapshot = ref<{ userId: string; data: WorkBreakToday }>()
  const date = ref(todayWorkBreakInShanghai())
  const today = computed(() => {
    const current = snapshot.value
    if (current && current.userId === userId.value && current.data.date === date.value) return current.data
  })
  let queue: Promise<unknown> = Promise.resolve()

  const assertUser = (id: string) => {
    if (!id || userId.value !== id) throw new Error('登录状态已变化，请重试')
  }

  const forUser = <T>(task: (id: string) => Promise<T>) => {
    const id = userId.value
    const pending = queue.then(() => {
      if (!id || userId.value !== id) throw new Error('登录状态已变化，请重试')
      return task(id)
    })
    queue = pending.catch(() => undefined)
    return pending
  }

  const load = async (id: string) => {
    date.value = todayWorkBreakInShanghai()
    const data = await getWorkBreakToday()
    assertUser(id)
    date.value = data.date
    snapshot.value = { userId: id, data }
    return data
  }

  const refresh = () => forUser(load)

  const record = (key: BreakKey) => {
    const clientEventId = createClientEventId()
    return forUser(async id => {
      date.value = todayWorkBreakInShanghai()
      const current = today.value ?? await load(id)
      const event = await createWorkBreak(key, clientEventId).catch(error => {
        if (!(error instanceof ApiError) || error.statusCode !== undefined) throw error
        assertUser(id)
        return createWorkBreak(key, clientEventId)
      })
      assertUser(id)
      const day: WorkBreakToday = event.date === current.date
        ? current
        : { date: event.date, counts: emptyWorkBreakCounts(), total: 0, actions: [], sharing: current.sharing }
      if (!day.actions.some(item => item.id === event.id)) {
        date.value = event.date
        snapshot.value = {
          userId: id,
          data: {
            ...day,
            counts: { ...day.counts, [key]: day.counts[key] + 1 },
            total: day.total + 1,
            actions: [...day.actions, { id: event.id, actionKey: event.actionKey }],
          },
        }
      }
      return today.value?.total
    })
  }

  const setSharing = (enabled: boolean) => forUser(async id => {
    const current = today.value ?? await load(id)
    const sharing = await updateWorkBreakSharing(enabled)
    assertUser(id)
    snapshot.value = { userId: id, data: { ...current, sharing } }
  })

  return { userId, today, refresh, record, setSharing }
})
