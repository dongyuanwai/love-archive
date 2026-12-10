import { apiRequest } from './request'
import { emptyWorkBreakCounts, type BreakKey, type WorkBreakCounts } from '@/utils/work-breaks'

export interface WorkBreakSharing {
  available: boolean
  enabled: boolean
}

export interface WorkBreakEvent {
  id: string
  actionKey: BreakKey
}

export interface WorkBreakToday {
  date: string
  total: number
  counts: WorkBreakCounts
  actions: WorkBreakEvent[]
  sharing: WorkBreakSharing
}

export type PartnerWorkBreakToday =
  | { date: string; status: 'unbound' | 'private' }
  | { date: string; status: 'visible'; total: number; counts: WorkBreakCounts }

export const getWorkBreakToday = async (): Promise<WorkBreakToday> => {
  const data = await apiRequest<WorkBreakToday>({ path: '/work-breaks/today' })
  return { ...data, counts: { ...emptyWorkBreakCounts(), ...data.counts } }
}

export const getPartnerWorkBreakToday = async (): Promise<PartnerWorkBreakToday> => {
  const data = await apiRequest<PartnerWorkBreakToday>({ path: '/work-breaks/partner/today' })
  if (data.status !== 'visible') return data
  return { ...data, counts: { ...emptyWorkBreakCounts(), ...data.counts } }
}

export const createWorkBreak = (actionKey: BreakKey, clientEventId: string) =>
  apiRequest<WorkBreakEvent & { date: string }>({
    path: '/work-breaks',
    method: 'POST',
    data: { actionKey, clientEventId },
  })

export const updateWorkBreakSharing = (enabled: boolean) =>
  apiRequest<WorkBreakSharing>({ path: '/work-breaks/sharing', method: 'PATCH', data: { enabled } })
