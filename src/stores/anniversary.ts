import { defineStore } from 'pinia'
import {
  createImportantDay,
  deleteImportantDay,
  getImportantDay,
  getNearestImportantDay,
  listImportantDays,
  updateImportantDay,
  type ImportantDayDraft,
} from '@/api/important-days'
import type { Anniversary, AnniversaryKind } from '@/types/domain'
import { sortAnniversaries } from '@/utils/anniversary'

export type AnniversaryDraft = Omit<ImportantDayDraft, 'kind'> & { kind: AnniversaryKind }

let listRequestId = 0
let nearestRequestId = 0

const errorMessage = (error: unknown) => error instanceof Error ? error.message : '加载重要日子失败'
const counterStoragePrefix = 'love-archive:day-counters:'
const isDayCounter = (item: Pick<Anniversary, 'kind'>) => item.kind === 'day_counter'
const readLocalCounters = (userId: string): Anniversary[] => {
  if (!userId) return []
  try {
    const value = uni.getStorageSync(`${counterStoragePrefix}${userId}`)
    return Array.isArray(value) ? value.filter((item) => item?.kind === 'day_counter') : []
  } catch {
    return []
  }
}

export const useAnniversaryStore = defineStore('anniversary', {
  state: () => ({
    items: [] as Anniversary[],
    localCounters: [] as Anniversary[],
    nearestItem: null as Anniversary | null,
    currentUserId: '',
    loaded: false,
    loading: false,
    error: '',
    nearestLoaded: false,
    nearestLoading: false,
    nearestError: '',
  }),
  getters: {
    sortedItems: (state): Anniversary[] => sortAnniversaries([...state.localCounters, ...state.items]),
    itemById: (state) => (id: string) => [...state.localCounters, ...state.items].find((item) => item.id === id),
  },
  actions: {
    prepareUser(userId?: string) {
      const normalizedUserId = userId || ''
      if (this.currentUserId === normalizedUserId) return
      listRequestId += 1
      nearestRequestId += 1
      this.currentUserId = normalizedUserId
      this.items = []
      this.localCounters = readLocalCounters(normalizedUserId)
      this.nearestItem = null
      this.loaded = false
      this.loading = false
      this.error = ''
      this.nearestLoaded = false
      this.nearestLoading = false
      this.nearestError = ''
    },
    reset() {
      this.prepareUser('')
    },
    async loadForUser(userId?: string, force = false) {
      this.prepareUser(userId)
      if (!this.currentUserId || this.loading || (this.loaded && !force)) return
      const requestId = ++listRequestId
      this.loading = true
      this.error = ''
      try {
        const pageSize = 50
        const firstPage = await listImportantDays({ page: 1, pageSize })
        const items = [...firstPage.items]
        const pageCount = Math.ceil(firstPage.pagination.total / pageSize)
        for (let page = 2; page <= pageCount; page += 1) {
          const result = await listImportantDays({ page, pageSize })
          items.push(...result.items)
        }
        if (requestId !== listRequestId) return
        this.items = items
        this.nearestItem = sortAnniversaries(items).find((item) => !item.archived) || null
        this.loaded = true
      } catch (error) {
        if (requestId === listRequestId) this.error = errorMessage(error)
      } finally {
        if (requestId === listRequestId) this.loading = false
      }
    },
    async loadNearest(userId?: string, force = false) {
      this.prepareUser(userId)
      if (!this.currentUserId || this.nearestLoading || (this.nearestLoaded && !force)) return
      const requestId = ++nearestRequestId
      this.nearestLoading = true
      this.nearestError = ''
      try {
        const item = await getNearestImportantDay()
        if (requestId !== nearestRequestId) return
        this.nearestItem = item
        this.nearestLoaded = true
      } catch (error) {
        if (requestId === nearestRequestId) this.nearestError = errorMessage(error)
      } finally {
        if (requestId === nearestRequestId) this.nearestLoading = false
      }
    },
    async loadDetail(id: string) {
      const localItem = this.localCounters.find((item) => item.id === id)
      if (localItem) return localItem
      const item = await getImportantDay(id)
      const index = this.items.findIndex((current) => current.id === id)
      if (index >= 0) this.items[index] = item
      else this.items.push(item)
      return item
    },
    async create(draft: AnniversaryDraft) {
      if (draft.kind === 'day_counter') {
        const timestamp = new Date().toISOString()
        const item: Anniversary = {
          ...draft,
          id: `local-day-counter-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          kind: 'day_counter',
          calendarType: 'solar',
          repeat: 'once',
          reminderDaysBefore: [],
          creatorId: this.currentUserId,
          archived: false,
          createdAt: timestamp,
          updatedAt: timestamp,
        }
        this.localCounters.push(item)
        uni.setStorageSync(`${counterStoragePrefix}${this.currentUserId}`, this.localCounters)
        return item
      }
      const item = await createImportantDay(draft as ImportantDayDraft)
      this.items.push(item)
      this.loaded = true
      this.nearestLoaded = false
      return item
    },
    async update(id: string, draft: AnniversaryDraft) {
      const localIndex = this.localCounters.findIndex((item) => item.id === id)
      if (localIndex >= 0) {
        if (draft.kind !== 'day_counter') throw new Error('日子计数暂不支持切换为其他类型')
        const currentItem = this.localCounters[localIndex]
        if (!currentItem) throw new Error('没有找到这个日子计数')
        const item: Anniversary = {
          ...currentItem,
          ...draft,
          kind: 'day_counter',
          calendarType: 'solar',
          repeat: 'once',
          reminderDaysBefore: [],
          updatedAt: new Date().toISOString(),
        }
        this.localCounters[localIndex] = item
        uni.setStorageSync(`${counterStoragePrefix}${this.currentUserId}`, this.localCounters)
        return item
      }
      if (isDayCounter(draft)) throw new Error('请单独新增一个日子计数')
      const item = await updateImportantDay(id, draft as ImportantDayDraft)
      const index = this.items.findIndex((current) => current.id === id)
      if (index >= 0) this.items[index] = item
      else this.items.push(item)
      this.nearestLoaded = false
      return item
    },
    async remove(id: string) {
      const localIndex = this.localCounters.findIndex((item) => item.id === id)
      if (localIndex >= 0) {
        this.localCounters.splice(localIndex, 1)
        uni.setStorageSync(`${counterStoragePrefix}${this.currentUserId}`, this.localCounters)
        return
      }
      await deleteImportantDay(id)
      this.items = this.items.filter((item) => item.id !== id)
      if (this.nearestItem?.id === id) this.nearestItem = null
      this.nearestLoaded = false
    },
  },
})
